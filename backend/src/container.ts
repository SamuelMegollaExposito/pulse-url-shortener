import type { PrismaClient } from '@prisma/client';
import type { Redis } from 'ioredis';
import { AuthService } from './application/services/auth.service.js';
import type { Env } from './config/env.js';
import { createPrismaClient } from './infrastructure/db/prisma-client.js';
import { createRedisClient } from './infrastructure/redis/redis-client.js';
import { PrismaUserRepository } from './infrastructure/repositories/prisma-user.repository.js';
import { BcryptPasswordHasher } from './infrastructure/security/bcrypt-password-hasher.js';

/**
 * Object graph of the application (Composition Root).
 *
 * @description Every concrete implementation is wired exactly once here. The rest of the code
 * receives its collaborators through constructors, which keeps modules decoupled and lets tests
 * swap any dependency.
 */
export interface Container {
  env: Readonly<Env>;
  prisma: PrismaClient;
  redis: Redis;
  authService: AuthService;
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
  const prisma = createPrismaClient(env.DATABASE_URL);
  const redis = createRedisClient(env.REDIS_URL);

  const userRepository = new PrismaUserRepository(prisma);
  const passwordHasher = new BcryptPasswordHasher(env.BCRYPT_ROUNDS);
  const authService = new AuthService(userRepository, passwordHasher);

  return {
    env,
    prisma,
    redis,
    authService,
    async dispose() {
      await Promise.allSettled([prisma.$disconnect(), redis.quit()]);
    },
  };
}
