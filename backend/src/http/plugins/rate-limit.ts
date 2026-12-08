import type { FastifyReply, FastifyRequest } from 'fastify';
import { RateLimitError } from '../../domain/errors.js';
import type { RateLimiter } from '../../domain/ports/rate-limiter.js';

/** Declarative rate-limit policy for a group of routes. */
export interface RateLimitPolicy {
  /** Policy name, part of the Redis key (`rl:<name>:<subject>`). */
  name: string;
  /** Maximum requests per window. */
  limit: number;
  /** Window length in milliseconds. */
  windowMs: number;
  /**
   * Derives the subject being limited. Defaults to the client IP (honouring `X-Forwarded-For`
   * when `trustProxy` is enabled).
   */
  keyGenerator?: (request: FastifyRequest) => string;
}

/**
 * Creates an `onRequest`/`preHandler` hook enforcing `policy`.
 *
 * @param limiter - Distributed rate limiter.
 * @param policy - Limits and key strategy.
 * @returns An async hook usable in a route's `onRequest` or `preHandler` array.
 *
 * @description Every response carries the de-facto standard headers:
 *  - `X-RateLimit-Limit`     — budget per window.
 *  - `X-RateLimit-Remaining` — requests left.
 *  - `X-RateLimit-Reset`     — seconds until a slot frees up.
 *  - `Retry-After`           — only on `429 Too Many Requests`.
 *
 * @throws {RateLimitError} When the budget is exhausted (mapped to `429` by the error handler).
 */
export function rateLimit(limiter: RateLimiter, policy: RateLimitPolicy) {
  const keyOf = policy.keyGenerator ?? ((request: FastifyRequest) => request.ip);

  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const result = await limiter.consume(
      `rl:${policy.name}:${keyOf(request)}`,
      policy.limit,
      policy.windowMs,
    );
    const resetSeconds = Math.max(1, Math.ceil(result.resetMs / 1000));
    reply.header('X-RateLimit-Limit', result.limit);
    reply.header('X-RateLimit-Remaining', result.remaining);
    reply.header('X-RateLimit-Reset', resetSeconds);

    if (!result.allowed) {
      reply.header('Retry-After', resetSeconds);
      throw new RateLimitError(resetSeconds);
    }
  };
}
