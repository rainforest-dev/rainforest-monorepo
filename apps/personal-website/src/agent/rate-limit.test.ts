import { describe, expect, it } from 'vitest';

import { rateLimit } from './rate-limit';

describe('rateLimit', () => {
  it('lets a client make up to the limit in one window, then refuses', () => {
    const limiter = rateLimit(2, 1000);
    expect(limiter.take('a', 0)).toBe(true);
    expect(limiter.take('a', 10)).toBe(true);
    expect(limiter.take('a', 20)).toBe(false);
    expect(limiter.take('b', 20)).toBe(true);
  });

  it('starts a new window once the old one has passed', () => {
    const limiter = rateLimit(1, 1000);
    expect(limiter.take('a', 0)).toBe(true);
    expect(limiter.take('a', 999)).toBe(false);
    expect(limiter.take('a', 1000)).toBe(true);
  });
});
