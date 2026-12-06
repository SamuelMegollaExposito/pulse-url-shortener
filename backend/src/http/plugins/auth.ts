import fastifyJwt from '@fastify/jwt';
import type { FastifyRequest } from 'fastify';
import fp from 'fastify-plugin';
import { UnauthorizedError } from '../../domain/errors.js';

/** Claims embedded in every access token. */
export interface AccessTokenClaims {
  /** Subject: the user id. */
  sub: string;
  email: string;
}

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: AccessTokenClaims;
    user: AccessTokenClaims;
  }
}

declare module 'fastify' {
  interface FastifyInstance {
    /**
     * `onRequest` guard that verifies the `Authorization: Bearer <jwt>` header and populates
     * `request.user`.
     *
     * @throws {UnauthorizedError} When the token is missing, malformed or expired.
     */
    authenticate(request: FastifyRequest): Promise<void>;
  }
}

/** Options of {@link authPlugin}. */
export interface AuthPluginOptions {
  secret: string;
  expiresIn: string;
}

/**
 * Registers `@fastify/jwt` (HS256) and the `authenticate` decorator.
 *
 * @description Wrapped with `fastify-plugin` so the decorator escapes Fastify's encapsulation
 * and becomes available to every route module.
 */
export const authPlugin = fp<AuthPluginOptions>(
  async (app, options) => {
    await app.register(fastifyJwt, {
      secret: options.secret,
      sign: { expiresIn: options.expiresIn },
    });

    app.decorate('authenticate', async (request: FastifyRequest): Promise<void> => {
      try {
        await request.jwtVerify();
      } catch {
        throw new UnauthorizedError('Missing, invalid or expired access token', 'INVALID_TOKEN');
      }
    });
  },
  { name: 'pulse-auth' },
);
