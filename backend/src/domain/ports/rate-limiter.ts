/** Outcome of a rate-limit check. */
export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  /** Requests still available in the current window. */
  remaining: number;
  /** Milliseconds until the oldest counted request leaves the window. */
  resetMs: number;
}

/**
 * Distributed rate limiter port.
 */
export interface RateLimiter {
  /**
   * Atomically records one request for `key` if the budget allows it.
   *
   * @param key - Bucket identifier (e.g. `rl:redirect:203.0.113.7`).
   * @param limit - Maximum requests per window.
   * @param windowMs - Window length in milliseconds.
   * @returns Whether the request is allowed plus header metadata.
   */
  consume(key: string, limit: number, windowMs: number): Promise<RateLimitResult>;
}
