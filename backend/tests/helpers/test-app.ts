import type { FastifyInstance } from 'fastify';
import supertest from 'supertest';
import { loadEnv } from '../../src/config/env.js';
import { createContainer, type Container } from '../../src/container.js';
import { buildApp } from '../../src/http/app.js';

/** Everything an integration test needs. */
export interface TestContext {
  app: FastifyInstance;
  container: Container;
  http: ReturnType<typeof supertest>;
  close(): Promise<void>;
}

/**
 * Boots the real application against the test infrastructure.
 *
 * @param overrides - Environment overrides (e.g. tight rate limits for a specific test).
 * @returns A started app plus a Supertest agent bound to it.
 */
export async function createTestContext(
  overrides: Record<string, string> = {},
): Promise<TestContext> {
  const env = loadEnv({
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    DATABASE_URL: process.env.DATABASE_URL,
    REDIS_URL: process.env.REDIS_URL,
    JWT_SECRET: 'integration-test-secret-integration-test-secret',
    BCRYPT_ROUNDS: '4',
    CODE_SECRET: 'integration-test-code-secret',
    IP_HASH_SECRET: 'integration-test-ip-secret',
    PUBLIC_BASE_URL: 'http://pulse.test',
    CLICK_STREAM_KEY: 'test:clicks',
    RATE_LIMIT_REDIRECT_MAX: '1000',
    RATE_LIMIT_CREATE_MAX: '1000',
    RATE_LIMIT_AUTH_MAX: '1000',
    WORKER_BLOCK_MS: '50',
    ...overrides,
  });
  const container = createContainer(env);
  const app = await buildApp(container);
  await app.ready();
  return {
    app,
    container,
    http: supertest(app.server),
    async close() {
      await app.close();
      await container.dispose();
    },
  };
}

/**
 * Wipes every table and the Redis test database.
 *
 * @param container - Container whose connections are used.
 */
export async function resetState(container: Container): Promise<void> {
  await container.prisma.$executeRawUnsafe(
    'TRUNCATE TABLE click_events, short_urls, users RESTART IDENTITY CASCADE',
  );
  await container.redis.flushdb();
}

/**
 * Registers a user through the public API.
 *
 * @param context - Test context.
 * @param email - Account e-mail.
 * @returns The bearer token and user id.
 */
export async function registerUser(
  context: TestContext,
  email = 'owner@example.com',
): Promise<{ token: string; userId: string }> {
  const response = await context.http
    .post('/api/v1/auth/register')
    .send({ email, name: 'Test User', password: 'correct-horse-battery' })
    .expect(201);
  return { token: response.body.token as string, userId: response.body.user.id as string };
}
