import { linkStatus } from '../../domain/entities.js';
import { GoneError, NotFoundError } from '../../domain/errors.js';
import type { ClickQueue } from '../../domain/ports/click-queue.js';
import type { Logger } from '../../domain/ports/logger.js';
import type { ShortUrlRepository } from '../../domain/ports/short-url.repository.js';
import type { CachedUrl, UrlCache } from '../../domain/ports/url-cache.js';
import { SHORT_CODE_PATTERN } from '../../shared/slug.js';

/** Request metadata captured for analytics. */
export interface VisitorContext {
  ip: string;
  userAgent: string;
  referrer: string | null;
  country: string | null;
}

/** Outcome of a successful resolution. */
export interface RedirectResult {
  targetUrl: string;
  /** Whether the link came from Redis (`HIT`) or PostgreSQL (`MISS`). */
  cacheStatus: 'HIT' | 'MISS';
}

/**
 * The redirect hot path: `code → target URL` in as few round-trips as possible.
 *
 * @description
 * **Cache-Aside (lazy loading):**
 *  1. `GET` the code from Redis → on hit, done (≈ sub-millisecond, no SQL).
 *  2. On miss, read PostgreSQL, then populate Redis for subsequent requests.
 *  3. Unknown codes are cached *negatively* for a short TTL, so a flood of random codes
 *     cannot translate into a flood of SQL queries.
 *
 * **Non-blocking analytics:** the click is enqueued with a fire-and-forget call: the promise is
 * deliberately *not awaited*, so neither Redis latency nor a broker failure can delay or break
 * the redirect. Failures are only logged.
 */
export class RedirectService {
  /**
   * @param links - Link repository (cache-miss path only).
   * @param cache - Redirect cache.
   * @param queue - Click event producer.
   * @param hashIp - IP pseudonymization function.
   * @param logger - Logger for swallowed background errors.
   * @param now - Clock, injectable for tests.
   */
  constructor(
    private readonly links: ShortUrlRepository,
    private readonly cache: UrlCache,
    private readonly queue: ClickQueue,
    private readonly hashIp: (ip: string) => string,
    private readonly logger: Logger,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /**
   * Resolves a short code and records the visit asynchronously.
   *
   * @param code - Short code from the URL path.
   * @param visitor - Request metadata for analytics.
   * @returns The target URL and the cache status.
   * @throws {NotFoundError} When the code does not exist.
   * @throws {GoneError} When the link is disabled or expired.
   */
  async resolve(code: string, visitor: VisitorContext): Promise<RedirectResult> {
    if (!SHORT_CODE_PATTERN.test(code)) {
      throw new NotFoundError('Short link not found', 'LINK_NOT_FOUND');
    }

    const { entry, cacheStatus } = await this.lookup(code);

    const status = linkStatus(
      { isActive: entry.isActive, expiresAt: entry.expiresAt ? new Date(entry.expiresAt) : null },
      this.now(),
    );
    if (status === 'disabled') throw new GoneError('This link has been disabled', 'LINK_DISABLED');
    if (status === 'expired') throw new GoneError('This link has expired', 'LINK_EXPIRED');

    this.trackClick(entry.id, visitor);
    return { targetUrl: entry.targetUrl, cacheStatus };
  }

  private async lookup(code: string): Promise<{ entry: CachedUrl; cacheStatus: 'HIT' | 'MISS' }> {
    const cached = await this.cache.get(code);
    if (cached.kind === 'hit') return { entry: cached.value, cacheStatus: 'HIT' };
    if (cached.kind === 'negative') {
      throw new NotFoundError('Short link not found', 'LINK_NOT_FOUND');
    }

    const link = await this.links.findByCode(code);
    if (!link) {
      void this.cache.setNegative(code);
      throw new NotFoundError('Short link not found', 'LINK_NOT_FOUND');
    }

    const entry: CachedUrl = {
      id: link.id,
      targetUrl: link.targetUrl,
      isActive: link.isActive,
      expiresAt: link.expiresAt ? link.expiresAt.toISOString() : null,
    };
    void this.cache.set(code, entry);
    return { entry, cacheStatus: 'MISS' };
  }

  /** Fire-and-forget: intentionally not awaited by {@link resolve}. */
  private trackClick(shortUrlId: string, visitor: VisitorContext): void {
    this.queue
      .enqueue({
        shortUrlId,
        clickedAt: this.now().toISOString(),
        ipHash: this.hashIp(visitor.ip),
        userAgent: visitor.userAgent.slice(0, 512),
        referrer: visitor.referrer ? visitor.referrer.slice(0, 1024) : null,
        country: visitor.country,
      })
      .catch((error: unknown) => {
        this.logger.warn({ err: error, shortUrlId }, 'Failed to enqueue click event');
      });
  }
}
