import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Container } from '../container.js';
import { authPlugin } from './plugins/auth.js';
import { registerErrorHandler } from './plugins/error-handler.js';
import { authRoutes } from './routes/auth.routes.js';
import { healthRoutes } from './routes/health.routes.js';

/**
 * Builds (but does not start) the Fastify application.
 *
 * @param container - Fully wired dependency container.
 * @returns A ready-to-listen Fastify instance.
 *
 * @description Separating construction from `listen()` allows the integration tests to drive the
 * exact same application through Supertest without opening a public port.
 */
export async function buildApp(container: Container): Promise<FastifyInstance> {
  const { env } = container;

  const app = Fastify({
    logger:
      env.LOG_LEVEL === 'silent'
        ? false
        : { level: env.LOG_LEVEL, redact: ['req.headers.authorization'] },
    trustProxy: env.TRUST_PROXY,
    bodyLimit: 64 * 1024,
  });

  registerErrorHandler(app);

  // The API returns JSON only, so the HTML-oriented CSP adds nothing here.
  await app.register(helmet, { contentSecurityPolicy: false });
  await app.register(cors, {
    origin: env.CORS_ORIGINS.length > 0 ? env.CORS_ORIGINS : false,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  });
  await app.register(authPlugin, { secret: env.JWT_SECRET, expiresIn: env.JWT_EXPIRES_IN });

  await app.register(healthRoutes({ prisma: container.prisma, redis: container.redis }));
  await app.register(authRoutes({ authService: container.authService }), {
    prefix: '/api/v1/auth',
  });

  return app;
}
