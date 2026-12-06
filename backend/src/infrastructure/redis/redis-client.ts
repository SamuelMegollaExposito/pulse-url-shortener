import { Redis } from 'ioredis';

/**
 * Creates an ioredis client.
 *
 * @param url - Redis connection string (`redis://host:port/db`).
 * @param connectionName - Name shown in `CLIENT LIST`, useful when debugging.
 * @returns A connected (auto-reconnecting) client.
 *
 * @description `maxRetriesPerRequest` is bounded so that a Redis outage surfaces as an error
 * instead of hanging HTTP requests forever.
 */
export function createRedisClient(url: string, connectionName = 'pulse-api'): Redis {
  return new Redis(url, {
    connectionName,
    maxRetriesPerRequest: 3,
    enableReadyCheck: true,
  });
}
