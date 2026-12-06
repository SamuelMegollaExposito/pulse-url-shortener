import type { PrismaClient } from '@prisma/client';
import type { FastifyPluginAsync } from 'fastify';
import type { Redis } from 'ioredis';

/** Dependencies probed by the health check. */
export interface HealthRoutesDeps {
  prisma: PrismaClient;
  redis: Redis;
}

/**
 * Liveness/readiness endpoint used by Docker health checks and load balancers.
 *
 * `GET /health` → `200` when PostgreSQL and Redis answer, `503` otherwise.
 *
 * @param deps - Infrastructure clients to probe.
 * @returns A Fastify plugin.
 */
export function healthRoutes(deps: HealthRoutesDeps): FastifyPluginAsync {
  return async (app) => {
    app.get('/health', async (_request, reply) => {
      const [database, redis] = await Promise.all([
        deps.prisma.$queryRaw`SELECT 1`.then(() => 'up' as const).catch(() => 'down' as const),
        deps.redis
          .ping()
          .then(() => 'up' as const)
          .catch(() => 'down' as const),
      ]);
      const healthy = database === 'up' && redis === 'up';
      return reply.status(healthy ? 200 : 503).send({
        status: healthy ? 'ok' : 'degraded',
        checks: { database, redis },
        uptimeSeconds: Math.round(process.uptime()),
      });
    });
  };
}
