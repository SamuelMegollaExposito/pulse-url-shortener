import type { FastifyError, FastifyInstance } from 'fastify';
import { ZodError } from 'zod';
import { AppError } from '../../domain/errors.js';

/** Uniform error envelope returned by every failing endpoint. */
export interface ErrorResponseBody {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
  requestId: string;
}

/**
 * Registers the centralized error and 404 handlers.
 *
 * @param app - Fastify root instance.
 *
 * @description Mapping rules, in order:
 *  1. {@link AppError} subclasses → their own status code and `code`.
 *  2. `ZodError` (payload/query validation) → `400 VALIDATION_ERROR` with the list of issues.
 *  3. Fastify/plugin errors carrying a 4xx `statusCode` (malformed JSON, JWT, ...) → passthrough.
 *  4. Anything else → logged with stack trace and hidden behind a generic `500`.
 */
export function registerErrorHandler(app: FastifyInstance): void {
  app.setErrorHandler((error: FastifyError | Error, request, reply) => {
    const send = (status: number, code: string, message: string, details?: unknown) => {
      const body: ErrorResponseBody = {
        error: details === undefined ? { code, message } : { code, message, details },
        requestId: request.id,
      };
      return reply.status(status).send(body);
    };

    if (error instanceof AppError) {
      return send(error.statusCode, error.code, error.message, error.details);
    }

    if (error instanceof ZodError) {
      const details = error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      }));
      return send(400, 'VALIDATION_ERROR', 'Request validation failed', details);
    }

    const statusCode = 'statusCode' in error ? error.statusCode : undefined;
    if (typeof statusCode === 'number' && statusCode >= 400 && statusCode < 500) {
      const code = 'code' in error && typeof error.code === 'string' ? error.code : 'BAD_REQUEST';
      return send(statusCode, code, error.message);
    }

    request.log.error({ err: error }, 'Unhandled error');
    return send(500, 'INTERNAL_ERROR', 'An unexpected error occurred');
  });

  app.setNotFoundHandler((request, reply) => {
    const body: ErrorResponseBody = {
      error: {
        code: 'ROUTE_NOT_FOUND',
        message: `Route ${request.method} ${request.url} not found`,
      },
      requestId: request.id,
    };
    return reply.status(404).send(body);
  });
}
