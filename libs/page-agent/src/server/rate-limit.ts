export interface RateLimitOptions {
  /** Requests one client may make per window. */
  perClient: number;
  /** Requests everyone together may make per window. */
  total: number;
  windowMs: number;
  /** Injectable for tests. */
  now?: () => number;
}

export type RateDecision =
  | { ok: true }
  | { ok: false; scope: 'client' | 'total'; retryAfterSeconds: number };

/**
 * A fixed-window limiter held in this process's memory. On a serverless host each instance
 * counts on its own, so the caps are per instance: it bounds a burst and a runaway loop, not a
 * determined visitor. The spend ceiling that holds everywhere is the provider's own.
 */
export function rateLimiter({
  perClient,
  total,
  windowMs,
  now = Date.now,
}: RateLimitOptions) {
  let windowStart = now();
  let all = 0;
  const clients = new Map<string, number>();
  return function take(client: string): RateDecision {
    const time = now();
    if (time - windowStart >= windowMs) {
      windowStart = time;
      all = 0;
      clients.clear();
    }
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((windowStart + windowMs - time) / 1000),
    );
    if (all >= total) return { ok: false, scope: 'total', retryAfterSeconds };
    const used = clients.get(client) ?? 0;
    if (used >= perClient)
      return { ok: false, scope: 'client', retryAfterSeconds };
    all += 1;
    clients.set(client, used + 1);
    return { ok: true };
  };
}
