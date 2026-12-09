import type { FastifyPluginAsync } from 'fastify';
import { analyticsQuerySchema } from '../../application/dto/analytics.dto.js';
import { linkIdParamsSchema } from '../../application/dto/link.dto.js';
import type { AnalyticsService } from '../../application/services/analytics.service.js';

/** Dependencies of the analytics routes. */
export interface AnalyticsRoutesDeps {
  analyticsService: AnalyticsService;
}

/**
 * Analytics endpoints, mounted under `/api/v1`. All require a Bearer token.
 *
 * - `GET /analytics/overview?range=14d`           — account-wide KPIs, series and top links.
 * - `GET /links/:id/analytics?range=7d&granularity=hour` — full report of a single link.
 *
 * Query: `range` ∈ `24h | 7d | 14d | 30d` (default `14d`); `granularity` ∈ `hour | day`.
 *
 * @param deps - Injected services.
 * @returns A Fastify plugin.
 */
export function analyticsRoutes(deps: AnalyticsRoutesDeps): FastifyPluginAsync {
  return async (app) => {
    app.addHook('onRequest', app.authenticate);

    app.get('/analytics/overview', async (request) => {
      const query = analyticsQuerySchema.parse(request.query);
      return deps.analyticsService.getOverview(request.user.sub, query);
    });

    app.get('/links/:id/analytics', async (request) => {
      const { id } = linkIdParamsSchema.parse(request.params);
      const query = analyticsQuerySchema.parse(request.query);
      return deps.analyticsService.getLinkAnalytics(request.user.sub, id, query);
    });
  };
}
