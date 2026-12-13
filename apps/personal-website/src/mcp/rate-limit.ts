/**
 * Fixed-window rate limit for the public MCP endpoints (/mcp and /api/mcp).
 *
 * The site pays for no model, but the endpoint is open to anyone and every call renders profile
 * data, so a loop could still run up function time. Two budgets per window: one per client
 * address, so one agent cannot crowd out the rest, and one for the whole instance, so many
 * addresses cannot add up to a flood.
 *
 * The counts live in this instance's memory. Vercel runs several instances and recycles them,
 * so this is a ceiling per instance, not a global guarantee; that is enough to stop a runaway
 * loop, which is what it is for, without adding a store.
 */

export interface RateLimitOptions {
  /** Requests one client may make per window. */
  perClient: number;
  /** Requests the whole instance accepts per window. */
  total: number;
  windowMs: number;
  now?: () => number;
}

export type RateLimitVerdict =
  { ok: true } | { ok: false; retryAfterSeconds: number };

export const MCP_RATE_LIMIT: RateLimitOptions = {
  perClient: 60,
  total: 600,
  windowMs: 60_000,
};

export function createRateLimiter({
  perClient,
  total,
  windowMs,
  now = Date.now,
}: RateLimitOptions) {
  let windowStart = now();
  let totalCount = 0;
  let counts = new Map<string, number>();

  return (client: string): RateLimitVerdict => {
    const at = now();
    if (at - windowStart >= windowMs) {
      // A new window drops every old count at once, so the map never outgrows one window.
      windowStart = at;
      totalCount = 0;
      counts = new Map();
    }
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((windowStart + windowMs - at) / 1000),
    );
    const used = counts.get(client) ?? 0;
    if (used >= perClient || totalCount >= total) {
      return { ok: false, retryAfterSeconds };
    }
    counts.set(client, used + 1);
    totalCount += 1;
    return { ok: true };
  };
}

/** One limiter for both routes, so /mcp and /api/mcp share a client's budget. */
export const limitMcp = createRateLimiter(MCP_RATE_LIMIT);

/**
 * The address to count against: Vercel's own header first (it cannot be set by the client),
 * then the first X-Forwarded-For hop, then Astro's clientAddress.
 */
export function clientKey(request: Request, clientAddress?: string): string {
  const vercel = request.headers.get('x-vercel-forwarded-for');
  const forwarded = request.headers.get('x-forwarded-for');
  const first = (value: string | null) => value?.split(',')[0]?.trim() || null;
  return first(vercel) ?? first(forwarded) ?? clientAddress ?? 'unknown';
}

/** A JSON-RPC error over HTTP 429, so an MCP client sees a protocol error, not an HTML page. */
export function rateLimitedResponse(retryAfterSeconds: number): Response {
  return new Response(
    JSON.stringify({
      jsonrpc: '2.0',
      id: null,
      error: {
        code: -32000,
        message: `Rate limit reached. Retry in ${retryAfterSeconds} s.`,
      },
    }),
    {
      status: 429,
      headers: {
        'content-type': 'application/json',
        'retry-after': String(retryAfterSeconds),
        'cache-control': 'no-store',
      },
    },
  );
}
