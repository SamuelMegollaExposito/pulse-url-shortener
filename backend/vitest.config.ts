import { defineConfig } from 'vitest/config';
import { TEST_DATABASE_URL, TEST_REDIS_URL } from './tests/setup/test-env.js';

/**
 * Two Vitest projects:
 *  - `unit`        — pure logic with in-memory fakes, no infrastructure required.
 *  - `integration` — the real Fastify app driven through Supertest against PostgreSQL and Redis.
 */
export default defineConfig({
  test: {
    environment: 'node',
    // Integration files share one database, so test files run one after another.
    fileParallelism: false,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/scripts/**', 'src/server.ts', 'src/worker.ts'],
      reporter: ['text', 'lcov'],
    },
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include: ['tests/unit/**/*.test.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'integration',
          include: ['tests/integration/**/*.test.ts'],
          globalSetup: ['tests/setup/global-setup.ts'],
          testTimeout: 20_000,
          hookTimeout: 30_000,
          env: {
            DATABASE_URL: TEST_DATABASE_URL,
            REDIS_URL: TEST_REDIS_URL,
          },
        },
      },
    ],
  },
});
