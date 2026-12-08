import type { Redis } from 'ioredis';
import type { Logger } from '../../domain/ports/logger.js';
import type { CacheLookup, CachedUrl, UrlCache } from '../../domain/ports/url-cache.js';

/** Sentinel stored for codes known not to exist. */
const NEGATIVE_MARKER = '__none__';

/** Configuration of {@link RedisUrlCache}. */
export interface RedisUrlCacheOptions {
  /** TTL of positive entries (seconds). */
  ttlSeconds: number;
  /** TTL of negative entries (seconds) — short, so newly created codes appear quickly. */
  negativeTtlSeconds: number;
  /** Key namespace. */
  prefix?: string;
}

/**
 * Redis implementation of the Cache-Aside {@link UrlCache}.
 *
 * @description
 *  - Key layout: `url:<code>` → compact JSON `{ id, targetUrl, isActive, expiresAt }`.
 *  - **TTL jitter (±10%)** spreads expirations so thousands of hot keys written at the same time
 *    do not all expire in the same second (mitigates cache stampedes on PostgreSQL).
 *  - **Graceful degradation**: every Redis failure is logged and turned into a cache `miss`, so a
 *    Redis outage slows redirects down to database speed instead of breaking them.
 */
export class RedisUrlCache implements UrlCache {
  private readonly prefix: string;

  /**
   * @param redis - Shared Redis connection.
   * @param logger - Logger for degraded operations.
   * @param options - TTLs and key prefix.
   */
  constructor(
    private readonly redis: Redis,
    private readonly logger: Logger,
    private readonly options: RedisUrlCacheOptions,
  ) {
    this.prefix = options.prefix ?? 'url:';
  }

  /** @inheritdoc */
  async get(code: string): Promise<CacheLookup> {
    try {
      const raw = await this.redis.get(this.key(code));
      if (raw === null) return { kind: 'miss' };
      if (raw === NEGATIVE_MARKER) return { kind: 'negative' };
      return { kind: 'hit', value: JSON.parse(raw) as CachedUrl };
    } catch (error) {
      this.logger.warn({ err: error, code }, 'Redirect cache read failed, falling back to DB');
      return { kind: 'miss' };
    }
  }

  /** @inheritdoc */
  async set(code: string, value: CachedUrl): Promise<void> {
    await this.safely('set', code, () =>
      this.redis.set(
        this.key(code),
        JSON.stringify(value),
        'EX',
        this.jitter(this.options.ttlSeconds),
      ),
    );
  }

  /** @inheritdoc */
  async setNegative(code: string): Promise<void> {
    await this.safely('setNegative', code, () =>
      this.redis.set(this.key(code), NEGATIVE_MARKER, 'EX', this.options.negativeTtlSeconds),
    );
  }

  /** @inheritdoc */
  async invalidate(code: string): Promise<void> {
    await this.safely('invalidate', code, () => this.redis.del(this.key(code)));
  }

  private key(code: string): string {
    return `${this.prefix}${code}`;
  }

  private jitter(seconds: number): number {
    return Math.max(1, Math.round(seconds * (0.9 + Math.random() * 0.2)));
  }

  private async safely(operation: string, code: string, fn: () => Promise<unknown>): Promise<void> {
    try {
      await fn();
    } catch (error) {
      this.logger.warn({ err: error, code, operation }, 'Redirect cache write failed');
    }
  }
}
