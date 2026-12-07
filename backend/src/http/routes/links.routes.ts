import type { FastifyPluginAsync } from 'fastify';
import {
  createLinkSchema,
  linkIdParamsSchema,
  listLinksQuerySchema,
  updateLinkSchema,
} from '../../application/dto/link.dto.js';
import { presentLink } from '../../application/presenters/link.presenter.js';
import type { LinkService } from '../../application/services/link.service.js';
import type { RateLimiter } from '../../domain/ports/rate-limiter.js';
import { rateLimit } from '../plugins/rate-limit.js';

/** Dependencies of the link management routes. */
export interface LinksRoutesDeps {
  linkService: LinkService;
  rateLimiter: RateLimiter;
  publicBaseUrl: string;
  createLimit: { max: number; windowMs: number };
}

/**
 * Link management endpoints, mounted under `/api/v1/links`. All require a Bearer token.
 *
 * - `POST   /`     — create a link (generated Base62 code or custom slug), rate limited per user.
 * - `GET    /`     — paginated list of the caller's links (`page`, `pageSize`, `search`).
 * - `GET    /:id`  — link details.
 * - `PATCH  /:id`  — update target, title, active flag or expiry.
 * - `DELETE /:id`  — delete a link and its analytics.
 *
 * @param deps - Injected services and configuration.
 * @returns A Fastify plugin.
 */
export function linksRoutes(deps: LinksRoutesDeps): FastifyPluginAsync {
  const present = (link: Parameters<typeof presentLink>[0]) =>
    presentLink(link, deps.publicBaseUrl);

  return async (app) => {
    app.addHook('onRequest', app.authenticate);

    app.post(
      '/',
      {
        preHandler: [
          rateLimit(deps.rateLimiter, {
            name: 'create-link',
            limit: deps.createLimit.max,
            windowMs: deps.createLimit.windowMs,
            keyGenerator: (request) => request.user.sub,
          }),
        ],
      },
      async (request, reply) => {
        const input = createLinkSchema.parse(request.body);
        const link = await deps.linkService.create(request.user.sub, input);
        return reply.status(201).send({ link: present(link) });
      },
    );

    app.get('/', async (request) => {
      const query = listLinksQuerySchema.parse(request.query);
      const page = await deps.linkService.list(request.user.sub, query);
      return {
        items: page.items.map(present),
        page: query.page,
        pageSize: query.pageSize,
        total: page.total,
        totalPages: Math.max(1, Math.ceil(page.total / query.pageSize)),
      };
    });

    app.get('/:id', async (request) => {
      const { id } = linkIdParamsSchema.parse(request.params);
      return { link: present(await deps.linkService.get(request.user.sub, id)) };
    });

    app.patch('/:id', async (request) => {
      const { id } = linkIdParamsSchema.parse(request.params);
      const input = updateLinkSchema.parse(request.body);
      return { link: present(await deps.linkService.update(request.user.sub, id, input)) };
    });

    app.delete('/:id', async (request, reply) => {
      const { id } = linkIdParamsSchema.parse(request.params);
      await deps.linkService.delete(request.user.sub, id);
      return reply.status(204).send();
    });
  };
}
