import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RedirectService } from '../../src/application/services/redirect.service.js';
import type { RawClickEvent, ShortUrl } from '../../src/domain/entities.js';
import { GoneError, NotFoundError } from '../../src/domain/errors.js';
import type { ClickQueue } from '../../src/domain/ports/click-queue.js';
import type { Logger } from '../../src/domain/ports/logger.js';
import type { ShortUrlRepository } from '../../src/domain/ports/short-url.repository.js';
import type { CacheLookup, CachedUrl, UrlCache } from '../../src/domain/ports/url-cache.js';

const NOW = new Date('2026-12-10T12:00:00.000Z');

function makeLink(overrides: Partial<ShortUrl> = {}): ShortUrl {
  return {
    id: 'link-1',
    code: 'abc1234',
    targetUrl: 'https://example.com/landing',
    title: null,
    isCustom: false,
    isActive: true,
    expiresAt: null,
    clickCount: 0,
    userId: 'user-1',
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

/** In-memory cache that mimics the Redis adapter. */
class MemoryCache implements UrlCache {
  readonly entries = new Map<string, CachedUrl | 'negative'>();
  async get(code: string): Promise<CacheLookup> {
    const entry = this.entries.get(code);
    if (entry === undefined) return { kind: 'miss' };
    if (entry === 'negative') return { kind: 'negative' };
    return { kind: 'hit', value: entry };
  }
  async set(code: string, value: CachedUrl) {
    this.entries.set(code, value);
  }
  async setNegative(code: string) {
    this.entries.set(code, 'negative');
  }
  async invalidate(code: string) {
    this.entries.delete(code);
  }
}

const visitor = { ip: '203.0.113.9', userAgent: 'UnitTest/1.0', referrer: null, country: 'ES' };

describe('RedirectService', () => {
  let links: Map<string, ShortUrl>;
  let repository: ShortUrlRepository;
  let cache: MemoryCache;
  let queue: ClickQueue & { events: RawClickEvent[] };
  let logger: Logger;

  const service = () =>
    new RedirectService(
      repository,
      cache,
      queue,
      (ip) => `hash(${ip})`,
      logger,
      () => NOW,
    );

  beforeEach(() => {
    links = new Map([['abc1234', makeLink()]]);
    repository = {
      findByCode: vi.fn(async (code: string) => links.get(code) ?? null),
    } as unknown as ShortUrlRepository;
    cache = new MemoryCache();
    const events: RawClickEvent[] = [];
    queue = { events, enqueue: vi.fn(async (event: RawClickEvent) => void events.push(event)) };
    logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
  });

  it('reads the database on a cache miss and serves later requests from the cache', async () => {
    const first = await service().resolve('abc1234', visitor);
    const second = await service().resolve('abc1234', visitor);

    expect(first).toEqual({ targetUrl: 'https://example.com/landing', cacheStatus: 'MISS' });
    expect(second.cacheStatus).toBe('HIT');
    expect(repository.findByCode).toHaveBeenCalledTimes(1);
  });

  it('records a pseudonymized click per redirect', async () => {
    await service().resolve('abc1234', { ...visitor, referrer: 'https://x.com/post' });
    expect(queue.events).toEqual([
      {
        shortUrlId: 'link-1',
        clickedAt: NOW.toISOString(),
        ipHash: 'hash(203.0.113.9)',
        userAgent: 'UnitTest/1.0',
        referrer: 'https://x.com/post',
        country: 'ES',
      },
    ]);
  });

  it('caches unknown codes negatively to shield the database', async () => {
    await expect(service().resolve('missing', visitor)).rejects.toBeInstanceOf(NotFoundError);
    await expect(service().resolve('missing', visitor)).rejects.toBeInstanceOf(NotFoundError);
    expect(repository.findByCode).toHaveBeenCalledTimes(1);
    expect(queue.enqueue).not.toHaveBeenCalled();
  });

  it('rejects syntactically invalid codes without any I/O', async () => {
    await expect(service().resolve('../etc/passwd', visitor)).rejects.toBeInstanceOf(NotFoundError);
    expect(repository.findByCode).not.toHaveBeenCalled();
  });

  it('answers 410 for disabled and expired links', async () => {
    links.set('off', makeLink({ code: 'off', isActive: false }));
    links.set('old', makeLink({ code: 'old', expiresAt: new Date(NOW.getTime() - 1) }));
    await expect(service().resolve('off', visitor)).rejects.toMatchObject({
      code: 'LINK_DISABLED',
    });
    await expect(service().resolve('old', visitor)).rejects.toBeInstanceOf(GoneError);
    expect(queue.enqueue).not.toHaveBeenCalled();
  });

  it('never waits for the analytics queue (non-blocking redirect)', async () => {
    queue.enqueue = vi.fn(() => new Promise<void>(() => undefined)); // never settles
    const result = await Promise.race([
      service().resolve('abc1234', visitor),
      new Promise((_, reject) => setTimeout(() => reject(new Error('redirect blocked')), 100)),
    ]);
    expect(result).toMatchObject({ targetUrl: 'https://example.com/landing' });
  });

  it('keeps redirecting when the queue is down and logs the failure', async () => {
    queue.enqueue = vi.fn(async () => {
      throw new Error('Redis unavailable');
    });
    await expect(service().resolve('abc1234', visitor)).resolves.toMatchObject({
      cacheStatus: 'MISS',
    });
    await vi.waitFor(() => expect(logger.warn).toHaveBeenCalledOnce());
  });
});
