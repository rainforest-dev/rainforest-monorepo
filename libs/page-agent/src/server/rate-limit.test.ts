import { describe, expect, it } from 'vitest';

import { rateLimiter } from './rate-limit';

describe('rateLimiter', () => {
  it('stops one client at its cap without touching another', () => {
    const take = rateLimiter({
      perClient: 2,
      total: 10,
      windowMs: 60_000,
      now: () => 0,
    });
    expect(take('a')).toEqual({ ok: true });
    expect(take('a')).toEqual({ ok: true });
    expect(take('a')).toEqual({
      ok: false,
      scope: 'client',
      retryAfterSeconds: 60,
    });
    expect(take('b')).toEqual({ ok: true });
  });

  it('stops everyone at the total cap', () => {
    const take = rateLimiter({
      perClient: 5,
      total: 2,
      windowMs: 60_000,
      now: () => 0,
    });
    take('a');
    take('b');
    expect(take('c')).toMatchObject({ ok: false, scope: 'total' });
  });

  it('starts over in the next window and says how long is left in this one', () => {
    let time = 0;
    const take = rateLimiter({
      perClient: 1,
      total: 10,
      windowMs: 60_000,
      now: () => time,
    });
    take('a');
    time = 45_000;
    expect(take('a')).toEqual({
      ok: false,
      scope: 'client',
      retryAfterSeconds: 15,
    });
    time = 60_000;
    expect(take('a')).toEqual({ ok: true });
  });
});
