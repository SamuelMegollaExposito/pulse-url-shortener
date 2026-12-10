import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createTestContext,
  registerUser,
  resetState,
  type TestContext,
} from '../helpers/test-app.js';

describe('Sliding-window rate limiting', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestContext({
      RATE_LIMIT_REDIRECT_MAX: '5',
      RATE_LIMIT_REDIRECT_WINDOW_MS: '60000',
      RATE_LIMIT_CREATE_MAX: '3',
      RATE_LIMIT_AUTH_MAX: '20',
    });
  });
  afterAll(async () => ctx.close());
  beforeEach(async () => resetState(ctx.container));

  describe('SlidingWindowRateLimiter (Redis + Lua)', () => {
    it('admits exactly `limit` requests per window and reports the remaining budget', async () => {
      const limiter = ctx.container.rateLimiter;
      const results = [];
      for (let index = 0; index < 4; index += 1) {
        results.push(await limiter.consume('rl:unit:a', 3, 10_000));
      }
      expect(results.map((result) => result.allowed)).toEqual([true, true, true, false]);
      expect(results.map((result) => result.remaining)).toEqual([2, 1, 0, 0]);
      expect(results[3]!.resetMs).toBeGreaterThan(0);
      expect(results[3]!.resetMs).toBeLessThanOrEqual(10_000);
    });

    it('slides: capacity is recovered once old requests leave the window', async () => {
      const limiter = ctx.container.rateLimiter;
      expect((await limiter.consume('rl:unit:b', 2, 400)).allowed).toBe(true);
      expect((await limiter.consume('rl:unit:b', 2, 400)).allowed).toBe(true);
      expect((await limiter.consume('rl:unit:b', 2, 400)).allowed).toBe(false);
      await new Promise((resolve) => setTimeout(resolve, 450));
      expect((await limiter.consume('rl:unit:b', 2, 400)).allowed).toBe(true);
    });

    it('is atomic under concurrency: never admits more than the limit', async () => {
      const limiter = ctx.container.rateLimiter;
      const results = await Promise.all(
        Array.from({ length: 50 }, () => limiter.consume('rl:unit:c', 10, 10_000)),
      );
      expect(results.filter((result) => result.allowed)).toHaveLength(10);
    });

    it('keeps independent buckets per key', async () => {
      const limiter = ctx.container.rateLimiter;
      await limiter.consume('rl:unit:d1', 1, 10_000);
      expect((await limiter.consume('rl:unit:d1', 1, 10_000)).allowed).toBe(false);
      expect((await limiter.consume('rl:unit:d2', 1, 10_000)).allowed).toBe(true);
    });
  });

  describe('HTTP integration', () => {
    it('limits redirects per client IP with standard headers and 429', async () => {
      const ip = '203.0.113.10';
      for (let index = 0; index < 5; index += 1) {
        const response = await ctx.http.get('/anything').set('X-Forwarded-For', ip).expect(404);
        expect(response.headers['x-ratelimit-limit']).toBe('5');
        expect(response.headers['x-ratelimit-remaining']).toBe(String(4 - index));
      }

      const blocked = await ctx.http.get('/anything').set('X-Forwarded-For', ip).expect(429);
      expect(blocked.body.error.code).toBe('RATE_LIMITED');
      expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
      expect(blocked.headers['x-ratelimit-remaining']).toBe('0');

      // Another client is unaffected.
      await ctx.http.get('/anything').set('X-Forwarded-For', '203.0.113.11').expect(404);
    });

    it('limits link creation per authenticated user', async () => {
      const { token } = await registerUser(ctx);
      for (let index = 0; index < 3; index += 1) {
        await ctx.http
          .post('/api/v1/links')
          .set('Authorization', `Bearer ${token}`)
          .send({ targetUrl: 'https://example.com' })
          .expect(201);
      }
      const blocked = await ctx.http
        .post('/api/v1/links')
        .set('Authorization', `Bearer ${token}`)
        .send({ targetUrl: 'https://example.com' })
        .expect(429);
      expect(blocked.headers['retry-after']).toBeDefined();
    });
  });
});
