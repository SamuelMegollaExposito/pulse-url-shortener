import { randomBytes } from 'node:crypto';
import type { Redis } from 'ioredis';
import type { Logger } from '../../domain/ports/logger.js';
import type { RateLimitResult, RateLimiter } from '../../domain/ports/rate-limiter.js';

/**
 * Sliding-window-log algorithm, executed atomically inside Redis.
 *
 * KEYS[1] = bucket key (sorted set: member = request id, score = timestamp in ms)
 * ARGV[1] = window length (ms), ARGV[2] = limit, ARGV[3] = unique member id
 *
 * Steps:
 *  1. Read the clock from Redis itself (`TIME`) → every API replica shares one time source.
 *  2. `ZREMRANGEBYSCORE` evicts requests older than the window.
 *  3. `ZCARD` counts what is left; if below the limit, `ZADD` the current request.
 *  4. `PEXPIRE` lets idle buckets disappear automatically.
 *  5. The oldest remaining score tells when a slot frees up (→ `Retry-After`).
 *
 * Running these steps as one Lua script makes the check-then-act sequence atomic: two
 * concurrent requests can never both observe "limit − 1" and both be admitted.
 *
 * Returns `{ allowed (0|1), remaining, resetMs }`.
 */
export const SLIDING_WINDOW_LUA = `
local key = KEYS[1]
local window = tonumber(ARGV[1])
local limit = tonumber(ARGV[2])
local member = ARGV[3]

local time = redis.call('TIME')
local now = tonumber(time[1]) * 1000 + math.floor(tonumber(time[2]) / 1000)

redis.call('ZREMRANGEBYSCORE', key, '-inf', now - window)
local count = redis.call('ZCARD', key)
local allowed = 0
if count < limit then
  redis.call('ZADD', key, now, member)
  count = count + 1
  allowed = 1
end
redis.call('PEXPIRE', key, window)

local reset = window
local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
if oldest[2] then
  reset = window - (now - tonumber(oldest[2]))
end
return { allowed, math.max(limit - count, 0), reset }
`;

type SlidingWindowRedis = Redis & {
  pulseSlidingWindow(
    key: string,
    windowMs: number,
    limit: number,
    member: string,
  ): Promise<[number, number, number]>;
};

/**
 * Distributed, exact sliding-window rate limiter.
 *
 * @description Trade-off versus alternatives:
 *  - *Fixed window* (`INCR` + `EXPIRE`) is cheaper but allows 2× bursts at window boundaries.
 *  - *Token bucket* smooths bursts but needs two fields and floating-point refills.
 *  - *Sliding window log* (chosen) is exact with no boundary bursts; memory is O(limit) per
 *    active key, which is negligible for the limits used here (≤ a few hundred).
 *
 * The script is registered with `defineCommand`, so ioredis sends `EVALSHA` (script cached
 * server-side) and transparently falls back to `EVAL` after a Redis restart.
 */
export class SlidingWindowRateLimiter implements RateLimiter {
  private readonly redis: SlidingWindowRedis;
  private readonly instanceId = randomBytes(4).toString('hex');
  private counter = 0;

  /**
   * @param redis - Shared Redis connection.
   * @param logger - Logger for degraded operations.
   * @param failOpen - When Redis is unavailable: `true` admits traffic (availability first),
   * `false` rejects it by propagating the error.
   */
  constructor(
    redis: Redis,
    private readonly logger: Logger,
    private readonly failOpen = true,
  ) {
    redis.defineCommand('pulseSlidingWindow', { numberOfKeys: 1, lua: SLIDING_WINDOW_LUA });
    this.redis = redis as SlidingWindowRedis;
  }

  /** @inheritdoc */
  async consume(key: string, limit: number, windowMs: number): Promise<RateLimitResult> {
    this.counter = (this.counter + 1) % Number.MAX_SAFE_INTEGER;
    const member = `${this.instanceId}:${this.counter}`;
    try {
      const [allowed, remaining, resetMs] = await this.redis.pulseSlidingWindow(
        key,
        windowMs,
        limit,
        member,
      );
      return { allowed: allowed === 1, limit, remaining, resetMs };
    } catch (error) {
      this.logger.warn({ err: error, key }, 'Rate limiter unavailable');
      if (!this.failOpen) throw error;
      return { allowed: true, limit, remaining: limit, resetMs: windowMs };
    }
  }
}
