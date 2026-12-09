import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import Fastify, { type FastifyBaseLogger, type FastifyInstance } from 'fastify';
import type { Container } from '../container.js';
import { authPlugin } from './plugins/auth.js';
import { registerErrorHandler } from './plugins/error-handler.js';
import { rateLimit } from './plugins/rate-limit.js';
import { analyticsRoutes } from './routes/analytics.routes.js';
import { authRoutes } from './routes/auth.routes.js';
import { healthRoutes } from './routes/health.routes.js';
import { linksRoutes } from './routes/links.routes.js';
import { redirectRoutes } from './routes/redirect.routes.js';

/**
 * Builds (but does not start) the Fastify application.
 *
 * @param container - Fully wired dependency container.
 * @returns A ready-to-listen Fastify instance.
 *
 * @description Separating construction from `listen()` allows the integration tests to drive the
 * exact same application through Supertest without opening a public port.
 *
 * Route map:
 *  - `GET  /health`                       → liveness/readiness
 *  - `/api/v1/auth/*`                     → registration & login (rate limited per IP)
 *  - `/api/v1/links/*`                    → link management (JWT)
 *  - `/api/v1/analytics/*`, `/links/:id/analytics` → reports (JWT)
 *  - `GET  /:code`                        → public redirect (rate limited per IP)
 */
export async function buildApp(container: Container): Promise<FastifyInstance> {
  const { env } = container;

  const app = Fastify({
    loggerInstance: container.logger as FastifyBaseLogger,
    trustProxy: env.TRUST_PROXY,
    bodyLimit: 64 * 1024,
  });

  registerErrorHandler(app);

  await app.register(helmet, {
    // The API returns JSON (or tiny static error pages), so a CSP adds nothing here.
    contentSecurityPolicy: false,
    // Let target sites see the shortener as referrer origin, like mainstream shorteners do.
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  });
  await app.register(cors, {
    origin: env.CORS_ORIGINS.length > 0 ? env.CORS_ORIGINS : false,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    exposedHeaders: [
      'X-RateLimit-Limit',
      'X-RateLimit-Remaining',
      'X-RateLimit-Reset',
      'Retry-After',
    ],
  });
  await app.register(authPlugin, { secret: env.JWT_SECRET, expiresIn: env.JWT_EXPIRES_IN });

  await app.register(healthRoutes({ prisma: container.prisma, redis: container.redis }));

  await app.register(
    async (api) => {
      api.addHook(
        'onRequest',
        rateLimit(container.rateLimiter, {
          name: 'auth',
          limit: env.RATE_LIMIT_AUTH_MAX,
          windowMs: env.RATE_LIMIT_AUTH_WINDOW_MS,
        }),
      );
      await api.register(authRoutes({ authService: container.authService }));
    },
    { prefix: '/api/v1/auth' },
  );

  await app.register(
    linksRoutes({
      linkService: container.linkService,
      rateLimiter: container.rateLimiter,
      publicBaseUrl: env.PUBLIC_BASE_URL,
      createLimit: { max: env.RATE_LIMIT_CREATE_MAX, windowMs: env.RATE_LIMIT_CREATE_WINDOW_MS },
    }),
    { prefix: '/api/v1/links' },
  );

  await app.register(analyticsRoutes({ analyticsService: container.analyticsService }), {
    prefix: '/api/v1',
  });

  await app.register(
    redirectRoutes({
      redirectService: container.redirectService,
      rateLimiter: container.rateLimiter,
      limit: { max: env.RATE_LIMIT_REDIRECT_MAX, windowMs: env.RATE_LIMIT_REDIRECT_WINDOW_MS },
    }),
  );

  return app;
}
