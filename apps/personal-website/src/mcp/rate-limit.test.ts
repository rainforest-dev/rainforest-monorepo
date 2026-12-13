import { describe, expect, it } from 'vitest';

import {
  clientKey,
  createRateLimiter,
  rateLimitedResponse,
} from './rate-limit';

function clock(start = 0) {
  let t = start;
  return { now: () => t, advance: (ms: number) => (t += ms) };
}

describe('createRateLimiter', () => {
  it('lets a client through up to its budget, then refuses with the time left', () => {
    const c = clock();
    const limit = createRateLimiter({
      perClient: 2,
      total: 10,
      windowMs: 60_000,
      now: c.now,
    });

    expect(limit('a')).toEqual({ ok: true });
    expect(limit('a')).toEqual({ ok: true });
    c.advance(15_000);
    expect(limit('a')).toEqual({ ok: false, retryAfterSeconds: 45 });
  });

  it('keeps clients apart', () => {
    const limit = createRateLimiter({
      perClient: 1,
      total: 10,
      windowMs: 60_000,
      now: clock().now,
    });

    expect(limit('a').ok).toBe(true);
    expect(limit('a').ok).toBe(false);
    expect(limit('b').ok).toBe(true);
  });

  it('caps the whole instance across clients', () => {
    const limit = createRateLimiter({
      perClient: 5,
      total: 2,
      windowMs: 60_000,
      now: clock().now,
    });

    expect(limit('a').ok).toBe(true);
    expect(limit('b').ok).toBe(true);
    expect(limit('c').ok).toBe(false);
  });

  it('starts over in the next window', () => {
    const c = clock();
    const limit = createRateLimiter({
      perClient: 1,
      total: 1,
      windowMs: 60_000,
      now: c.now,
    });

    limit('a');
    expect(limit('a').ok).toBe(false);
    c.advance(60_000);
    expect(limit('a').ok).toBe(true);
  });

  it('does not count a refused request against the budget', () => {
    const c = clock();
    const limit = createRateLimiter({
      perClient: 1,
      total: 2,
      windowMs: 60_000,
      now: c.now,
    });

    limit('a');
    limit('a');
    limit('a');
    // `a`'s refusals left room in the instance budget for `b`.
    expect(limit('b').ok).toBe(true);
  });
});

describe('clientKey', () => {
  const req = (headers: Record<string, string>) =>
    new Request('https://rainforest.tools/mcp', { headers });

  it('prefers the Vercel header, which a client cannot set', () => {
    expect(
      clientKey(
        req({
          'x-vercel-forwarded-for': '1.1.1.1',
          'x-forwarded-for': '9.9.9.9',
        }),
      ),
    ).toBe('1.1.1.1');
  });

  it('takes the first X-Forwarded-For hop', () => {
    expect(clientKey(req({ 'x-forwarded-for': '2.2.2.2, 10.0.0.1' }))).toBe(
      '2.2.2.2',
    );
  });

  it('falls back to the connection address', () => {
    expect(clientKey(req({}), '3.3.3.3')).toBe('3.3.3.3');
    expect(clientKey(req({}))).toBe('unknown');
  });
});

describe('rateLimitedResponse', () => {
  it('is a JSON-RPC error over 429 with Retry-After', async () => {
    const response = rateLimitedResponse(30);
    expect(response.status).toBe(429);
    expect(response.headers.get('retry-after')).toBe('30');
    expect(await response.json()).toMatchObject({
      jsonrpc: '2.0',
      error: { code: -32000 },
    });
  });
});
