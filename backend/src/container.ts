import { hostname } from 'node:os';
import type { PrismaClient } from '@prisma/client';
import type { Redis } from 'ioredis';
import { pino, type Logger as PinoLogger } from 'pino';
import { AnalyticsService } from './application/services/analytics.service.js';
import { AuthService } from './application/services/auth.service.js';
import { LinkService } from './application/services/link.service.js';
import { RedirectService } from './application/services/redirect.service.js';
import { SequenceCodeGenerator } from './application/services/sequence-code-generator.js';
import type { Env } from './config/env.js';
import type { RateLimiter } from './domain/ports/rate-limiter.js';
import type { ShortUrlRepository } from './domain/ports/short-url.repository.js';
import type { UrlCache } from './domain/ports/url-cache.js';
import { createPrismaClient } from './infrastructure/db/prisma-client.js';
import { createRedisClient } from './infrastructure/redis/redis-client.js';
import { RedisStreamClickQueue } from './infrastructure/redis/redis-stream-click-queue.js';
import { RedisUrlCache } from './infrastructure/redis/redis-url-cache.js';
import { SlidingWindowRateLimiter } from './infrastructure/redis/sliding-window-rate-limiter.js';
import { PrismaAnalyticsRepository } from './infrastructure/repositories/prisma-analytics.repository.js';
import { PrismaClickEventRepository } from './infrastructure/repositories/prisma-click-event.repository.js';
import {
  PostgresSequenceProvider,
  PrismaShortUrlRepository,
} from './infrastructure/repositories/prisma-short-url.repository.js';
import { PrismaUserRepository } from './infrastructure/repositories/prisma-user.repository.js';
import { BcryptPasswordHasher } from './infrastructure/security/bcrypt-password-hasher.js';
import { IpAnonymizer } from './shared/ip-anonymizer.js';
import { ClickEventWorker } from './workers/click-event-worker.js';

/** Consumer group shared by every worker replica. */
export const CLICK_CONSUMER_GROUP = 'click-writers';

/**
 * Object graph of the application (Composition Root).
 *
 * @description Every concrete implementation is wired exactly once here. The rest of the code
 * receives its collaborators through constructors (Dependency Injection), which keeps modules
 * decoupled and lets tests swap or spy on any dependency.
 */
export interface Container {
  env: Readonly<Env>;
  logger: PinoLogger;
  prisma: PrismaClient;
  redis: Redis;
  shortUrlRepository: ShortUrlRepository;
  urlCache: UrlCache;
  rateLimiter: RateLimiter;
  authService: AuthService;
  linkService: LinkService;
  redirectService: RedirectService;
  analyticsService: AnalyticsService;
  /**
   * Builds a click worker with its own blocking Redis connection.
   *
   * @returns The worker (not started).
   */
  createClickWorker(): ClickEventWorker;
  /** Closes every network resource (DB pool, Redis sockets). */
  dispose(): Promise<void>;
}

/**
 * Builds the application object graph.
 *
 * @param env - Validated configuration.
 * @returns The fully wired container.
 */
export function createContainer(env: Readonly<Env>): Container {
  const logger = pino({
    level: env.LOG_LEVEL,
    enabled: env.LOG_LEVEL !== 'silent',
    redact: ['req.headers.authorization'],
  });
  const prisma = createPrismaClient(env.DATABASE_URL);
  const redis = createRedisClient(env.REDIS_URL);
  const extraConnections: Redis[] = [];

  // Repositories (infrastructure adapters).
  const userRepository = new PrismaUserRepository(prisma);
  const shortUrlRepository = new PrismaShortUrlRepository(prisma);
  const analyticsRepository = new PrismaAnalyticsRepository(prisma);
  const clickEventRepository = new PrismaClickEventRepository(prisma);

  // Redis-backed adapters.
  const urlCache = new RedisUrlCache(redis, logger, {
    ttlSeconds: env.CACHE_TTL_SECONDS,
    negativeTtlSeconds: env.NEGATIVE_CACHE_TTL_SECONDS,
  });
  const rateLimiter = new SlidingWindowRateLimiter(redis, logger);
  const streamOptions = {
    stream: env.CLICK_STREAM_KEY,
    group: CLICK_CONSUMER_GROUP,
    maxLength: env.CLICK_STREAM_MAX_LENGTH,
  };
  const clickQueue = new RedisStreamClickQueue(redis, {
    ...streamOptions,
    consumer: 'producer',
  });

  // Application services (use cases).
  const ipAnonymizer = new IpAnonymizer(env.IP_HASH_SECRET);
  const codeGenerator = new SequenceCodeGenerator(
    new PostgresSequenceProvider(prisma),
    env.CODE_SECRET,
  );
  const authService = new AuthService(userRepository, new BcryptPasswordHasher(env.BCRYPT_ROUNDS));
  const linkService = new LinkService(
    shortUrlRepository,
    codeGenerator,
    urlCache,
    env.PUBLIC_BASE_URL,
  );
  const redirectService = new RedirectService(
    shortUrlRepository,
    urlCache,
    clickQueue,
    (ip) => ipAnonymizer.hash(ip),
    logger,
  );
  const analyticsService = new AnalyticsService(analyticsRepository, linkService);

  return {
    env,
    logger,
    prisma,
    redis,
    shortUrlRepository,
    urlCache,
    rateLimiter,
    authService,
    linkService,
    redirectService,
    analyticsService,
    createClickWorker() {
      const connection = createRedisClient(env.REDIS_URL, 'pulse-worker');
      extraConnections.push(connection);
      const consumer = new RedisStreamClickQueue(connection, {
        ...streamOptions,
        consumer: `${hostname()}-${process.pid}`,
      });
      return new ClickEventWorker(consumer, clickEventRepository, logger, {
        batchSize: env.WORKER_BATCH_SIZE,
        blockMs: env.WORKER_BLOCK_MS,
      });
    },
    async dispose() {
      await Promise.allSettled([
        prisma.$disconnect(),
        redis.quit(),
        ...extraConnections.map((connection) => connection.quit()),
      ]);
    },
  };
}
