/**
 * Minimal projection of a link stored in the redirect cache.
 *
 * @description Only what the redirect path needs: target, status flags and the id used to
 * attribute click events. Keeping the payload tiny keeps Redis memory and (de)serialization
 * cost low.
 */
export interface CachedUrl {
  id: string;
  targetUrl: string;
  isActive: boolean;
  /** ISO-8601 or `null`. */
  expiresAt: string | null;
}

/**
 * Result of a cache lookup.
 *
 * - `hit`      → the link is cached.
 * - `negative` → the code is cached as *non-existent* (protects the DB from 404 floods).
 * - `miss`     → unknown to the cache, the caller must read the database.
 */
export type CacheLookup =
  { kind: 'hit'; value: CachedUrl } | { kind: 'negative' } | { kind: 'miss' };

/**
 * Read-through cache port for short-code resolution (Cache-Aside pattern).
 */
export interface UrlCache {
  /**
   * @param code - Short code.
   * @returns The lookup outcome. Implementations must degrade to `miss` on infrastructure errors.
   */
  get(code: string): Promise<CacheLookup>;

  /** Stores a positive entry with the configured TTL. */
  set(code: string, value: CachedUrl): Promise<void>;

  /** Stores a short-lived negative entry for an unknown code. */
  setNegative(code: string): Promise<void>;

  /** Removes any entry for `code` (called after every write to the link). */
  invalidate(code: string): Promise<void>;
}
