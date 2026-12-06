import type { FastifyPluginAsync } from 'fastify';
import { loginSchema, registerSchema } from '../../application/dto/auth.dto.js';
import type { AuthService } from '../../application/services/auth.service.js';

/** Dependencies of the authentication routes. */
export interface AuthRoutesDeps {
  authService: AuthService;
}

/**
 * Authentication endpoints, mounted under `/api/v1/auth`.
 *
 * - `POST /register` — create an account and return an access token (`201`).
 * - `POST /login`    — exchange credentials for an access token (`200`).
 * - `GET  /me`       — return the authenticated user's profile (`200`).
 *
 * @param deps - Injected application services.
 * @returns A Fastify plugin.
 */
export function authRoutes(deps: AuthRoutesDeps): FastifyPluginAsync {
  return async (app) => {
    app.post('/register', async (request, reply) => {
      const input = registerSchema.parse(request.body);
      const user = await deps.authService.register(input);
      const token = await reply.jwtSign({ sub: user.id, email: user.email });
      return reply.status(201).send({ token, user });
    });

    app.post('/login', async (request, reply) => {
      const input = loginSchema.parse(request.body);
      const user = await deps.authService.login(input);
      const token = await reply.jwtSign({ sub: user.id, email: user.email });
      return reply.send({ token, user });
    });

    app.get('/me', { onRequest: [app.authenticate] }, async (request) => {
      const user = await deps.authService.getProfile(request.user.sub);
      return { user };
    });
  };
}
