import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';
import type { RedirectService } from '../../application/services/redirect.service.js';
import { AppError } from '../../domain/errors.js';
import type { RateLimiter } from '../../domain/ports/rate-limiter.js';
import { countryFromHeaders } from '../../shared/geo.js';
import { rateLimit } from '../plugins/rate-limit.js';

/** Dependencies of the redirect route. */
export interface RedirectRoutesDeps {
  redirectService: RedirectService;
  rateLimiter: RateLimiter;
  limit: { max: number; windowMs: number };
}

/**
 * Public redirect endpoint: `GET /:code`.
 *
 * - `302 Found` + `Location` on success. `302` (not `301`) is deliberate: browsers cache `301`
 *   permanently and would bypass the shortener on later visits, losing analytics and making
 *   target edits or deactivation ineffective.
 * - `Cache-Control: private, no-store` for the same reason.
 * - `X-Cache: HIT | MISS` exposes the cache-aside outcome (observability / demo).
 * - `404` unknown code, `410` disabled or expired link, `429` rate limited. Browsers (`Accept:
 *   text/html`) get a small HTML page; API clients get the JSON error envelope.
 *
 * @param deps - Injected services.
 * @returns A Fastify plugin.
 */
export function redirectRoutes(deps: RedirectRoutesDeps): FastifyPluginAsync {
  return async (app) => {
    app.get<{ Params: { code: string } }>(
      '/:code',
      {
        onRequest: [
          rateLimit(deps.rateLimiter, {
            name: 'redirect',
            limit: deps.limit.max,
            windowMs: deps.limit.windowMs,
          }),
        ],
      },
      async (request, reply) => {
        try {
          const result = await deps.redirectService.resolve(request.params.code, {
            ip: request.ip,
            userAgent: request.headers['user-agent'] ?? '',
            referrer: request.headers.referer ?? null,
            country: countryFromHeaders(request.headers),
          });
          return reply
            .header('Cache-Control', 'private, no-store')
            .header('X-Cache', result.cacheStatus)
            .redirect(result.targetUrl, 302);
        } catch (error) {
          if (error instanceof AppError && wantsHtml(request)) {
            return sendHtmlError(reply, error);
          }
          throw error;
        }
      },
    );
  };
}

function wantsHtml(request: FastifyRequest): boolean {
  return (request.headers.accept ?? '').includes('text/html');
}

function sendHtmlError(reply: FastifyReply, error: AppError): FastifyReply {
  const title = error.statusCode === 410 ? 'Link unavailable' : 'Link not found';
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{font-family:system-ui,sans-serif;background:#0f172a;color:#e2e8f0;display:grid;place-items:center;min-height:100vh;margin:0}
main{text-align:center}h1{font-size:4rem;margin:0;color:#818cf8}p{color:#94a3b8}</style></head>
<body><main><h1>${error.statusCode}</h1><h2>${title}</h2><p>${error.message}.</p></main></body></html>`;
  return reply.status(error.statusCode).type('text/html; charset=utf-8').send(html);
}
