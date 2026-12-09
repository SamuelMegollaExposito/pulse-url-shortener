import type {
  AnalyticsRepository,
  AnalyticsScope,
  BreakdownItem,
  ClickSummary,
  Granularity,
  TimeRange,
  TimeSeriesPoint,
  TopLink,
} from '../../domain/ports/analytics.repository.js';
import type { AnalyticsQuery, AnalyticsRange } from '../dto/analytics.dto.js';
import type { LinkService } from './link.service.js';

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const BREAKDOWN_LIMIT = 8;

/** Resolved reporting window. */
export interface ResolvedRange extends TimeRange {
  range: AnalyticsRange;
  granularity: Granularity;
}

/** Full analytics report of a single link. */
export interface LinkAnalytics {
  range: ResolvedRange;
  summary: ClickSummary;
  timeseries: TimeSeriesPoint[];
  breakdowns: {
    browsers: BreakdownItem[];
    os: BreakdownItem[];
    devices: BreakdownItem[];
    referrers: BreakdownItem[];
    countries: BreakdownItem[];
  };
}

/** Account-wide dashboard report. */
export interface OverviewAnalytics {
  range: ResolvedRange;
  summary: ClickSummary;
  timeseries: TimeSeriesPoint[];
  topLinks: TopLink[];
  referrers: BreakdownItem[];
}

/**
 * Converts a preset (`24h`, `7d`, ...) into concrete, bucket-aligned UTC boundaries.
 *
 * @param query - Validated query.
 * @param now - Reference instant.
 * @returns `[from, to)` where `from` is aligned to the start of an hour/day bucket so the first
 * bucket of the chart is never partially empty.
 */
export function resolveRange(query: AnalyticsQuery, now: Date = new Date()): ResolvedRange {
  const granularity: Granularity = query.granularity ?? (query.range === '24h' ? 'hour' : 'day');
  const buckets = { '24h': 24, '7d': 7, '14d': 14, '30d': 30 }[query.range];
  const bucketsCount = granularity === 'hour' && query.range !== '24h' ? buckets * 24 : buckets;
  const unit = granularity === 'hour' ? HOUR_MS : DAY_MS;
  const alignedNow = Math.floor(now.getTime() / unit) * unit;
  return {
    range: query.range,
    granularity,
    from: new Date(alignedNow - (bucketsCount - 1) * unit),
    to: new Date(now.getTime() + 1),
  };
}

/**
 * Read-side analytics use cases.
 *
 * @description Queries for a report are independent, so they run concurrently with
 * `Promise.all`; each one is an index range scan on `(short_url_id, clicked_at)`.
 */
export class AnalyticsService {
  /**
   * @param analytics - Aggregation queries.
   * @param links - Used to enforce ownership before exposing any metric.
   * @param now - Clock, injectable for tests.
   */
  constructor(
    private readonly analytics: AnalyticsRepository,
    private readonly links: LinkService,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /**
   * @param userId - Caller (must own the link).
   * @param linkId - Link id.
   * @param query - Window and granularity.
   * @returns KPIs, time series and dimension breakdowns.
   * @throws {NotFoundError} When the caller does not own the link.
   */
  async getLinkAnalytics(
    userId: string,
    linkId: string,
    query: AnalyticsQuery,
  ): Promise<LinkAnalytics> {
    await this.links.get(userId, linkId);
    const range = resolveRange(query, this.now());
    const scope: AnalyticsScope = { shortUrlId: linkId };

    const [summary, timeseries, browsers, os, devices, referrers, countries] = await Promise.all([
      this.analytics.getSummary(scope, range),
      this.analytics.getTimeSeries(scope, range, range.granularity),
      this.analytics.getBreakdown(scope, range, 'browser', BREAKDOWN_LIMIT),
      this.analytics.getBreakdown(scope, range, 'os', BREAKDOWN_LIMIT),
      this.analytics.getBreakdown(scope, range, 'deviceType', BREAKDOWN_LIMIT),
      this.analytics.getBreakdown(scope, range, 'referrer', BREAKDOWN_LIMIT),
      this.analytics.getBreakdown(scope, range, 'country', BREAKDOWN_LIMIT),
    ]);

    return {
      range,
      summary,
      timeseries,
      breakdowns: { browsers, os, devices, referrers, countries },
    };
  }

  /**
   * @param userId - Caller.
   * @param query - Window and granularity.
   * @returns Aggregates across every link of the caller.
   */
  async getOverview(userId: string, query: AnalyticsQuery): Promise<OverviewAnalytics> {
    const range = resolveRange(query, this.now());
    const scope: AnalyticsScope = { userId };

    const [summary, timeseries, topLinks, referrers] = await Promise.all([
      this.analytics.getSummary(scope, range),
      this.analytics.getTimeSeries(scope, range, range.granularity),
      this.analytics.getTopLinks(userId, range, 5),
      this.analytics.getBreakdown(scope, range, 'referrer', 6),
    ]);

    return { range, summary, timeseries, topLinks, referrers };
  }
}
