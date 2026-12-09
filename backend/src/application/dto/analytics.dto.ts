import { z } from 'zod';

/** Supported reporting windows. */
export const ANALYTICS_RANGES = ['24h', '7d', '14d', '30d'] as const;
export type AnalyticsRange = (typeof ANALYTICS_RANGES)[number];

/**
 * Analytics query string.
 *
 * @description `granularity` defaults to `hour` for the 24h window and `day` otherwise.
 */
export const analyticsQuerySchema = z.object({
  range: z.enum(ANALYTICS_RANGES).default('14d'),
  granularity: z.enum(['hour', 'day']).optional(),
});

export type AnalyticsQuery = z.infer<typeof analyticsQuerySchema>;
