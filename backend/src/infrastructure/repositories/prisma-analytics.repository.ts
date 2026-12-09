import { Prisma, type PrismaClient } from '@prisma/client';
import type {
  AnalyticsRepository,
  AnalyticsScope,
  BreakdownDimension,
  BreakdownItem,
  ClickSummary,
  Granularity,
  TimeRange,
  TimeSeriesPoint,
  TopLink,
} from '../../domain/ports/analytics.repository.js';

/** Whitelist mapping API dimensions to SQL columns (never interpolate user input). */
const DIMENSION_COLUMNS: Record<BreakdownDimension, Prisma.Sql> = {
  browser: Prisma.raw('c.browser'),
  os: Prisma.raw('c.os'),
  deviceType: Prisma.raw('c.device_type'),
  referrer: Prisma.raw('c.referrer'),
  country: Prisma.raw('c.country'),
};

/**
 * Raw-SQL analytics queries on PostgreSQL.
 *
 * @description Aggregations are written in SQL (via Prisma's tagged templates, which are fully
 * parameterized) because they rely on PostgreSQL features the query builder cannot express:
 * `date_trunc(..., 'UTC')`, `generate_series` gap filling and `COUNT(DISTINCT ...)`.
 *
 * Every query constrains `short_url_id` (directly, or through the user's links) **and** a
 * `clicked_at` range, which is exactly the prefix of the composite index
 * `(short_url_id, clicked_at)` → index range scans, independent of total table size.
 */
export class PrismaAnalyticsRepository implements AnalyticsRepository {
  /**
   * @param prisma - Shared Prisma client.
   */
  constructor(private readonly prisma: PrismaClient) {}

  /** @inheritdoc */
  async getSummary(scope: AnalyticsScope, range: TimeRange): Promise<ClickSummary> {
    const rows = await this.prisma.$queryRaw<ClickSummary[]>`
      SELECT count(*)::int AS "clicks",
             count(DISTINCT c.ip_hash)::int AS "uniqueVisitors"
      FROM click_events c ${this.join(scope)}
      WHERE ${this.filter(scope, range)}`;
    return rows[0] ?? { clicks: 0, uniqueVisitors: 0 };
  }

  /** @inheritdoc */
  getTimeSeries(
    scope: AnalyticsScope,
    range: TimeRange,
    granularity: Granularity,
  ): Promise<TimeSeriesPoint[]> {
    const step = granularity === 'hour' ? '1 hour' : '1 day';
    return this.prisma.$queryRaw<TimeSeriesPoint[]>`
      SELECT b.bucket AS "bucket",
             COALESCE(a.clicks, 0)::int AS "clicks",
             COALESCE(a.visitors, 0)::int AS "uniqueVisitors"
      FROM generate_series(
             date_trunc(${granularity}::text, ${range.from}::timestamptz, 'UTC'),
             ${range.to}::timestamptz - interval '1 millisecond',
             ${step}::interval
           ) AS b(bucket)
      LEFT JOIN (
        SELECT date_trunc(${granularity}::text, c.clicked_at, 'UTC') AS bucket,
               count(*) AS clicks,
               count(DISTINCT c.ip_hash) AS visitors
        FROM click_events c ${this.join(scope)}
        WHERE ${this.filter(scope, range)}
        GROUP BY 1
      ) a ON a.bucket = b.bucket
      ORDER BY b.bucket`;
  }

  /** @inheritdoc */
  getBreakdown(
    scope: AnalyticsScope,
    range: TimeRange,
    dimension: BreakdownDimension,
    limit: number,
  ): Promise<BreakdownItem[]> {
    const column = DIMENSION_COLUMNS[dimension];
    return this.prisma.$queryRaw<BreakdownItem[]>`
      SELECT ${column} AS "label", count(*)::int AS "clicks"
      FROM click_events c ${this.join(scope)}
      WHERE ${this.filter(scope, range)}
      GROUP BY 1
      ORDER BY 2 DESC, 1 ASC
      LIMIT ${limit}`;
  }

  /** @inheritdoc */
  getTopLinks(userId: string, range: TimeRange, limit: number): Promise<TopLink[]> {
    return this.prisma.$queryRaw<TopLink[]>`
      SELECT s.id AS "id", s.code AS "code", s.title AS "title", count(c.id)::int AS "clicks"
      FROM short_urls s
      JOIN click_events c
        ON c.short_url_id = s.id
       AND c.clicked_at >= ${range.from}::timestamptz
       AND c.clicked_at < ${range.to}::timestamptz
      WHERE s.user_id = ${userId}::uuid
      GROUP BY s.id
      ORDER BY 4 DESC
      LIMIT ${limit}`;
  }

  private join(scope: AnalyticsScope): Prisma.Sql {
    return 'userId' in scope
      ? Prisma.sql`JOIN short_urls s ON s.id = c.short_url_id`
      : Prisma.empty;
  }

  private filter(scope: AnalyticsScope, range: TimeRange): Prisma.Sql {
    const owner =
      'userId' in scope
        ? Prisma.sql`s.user_id = ${scope.userId}::uuid`
        : Prisma.sql`c.short_url_id = ${scope.shortUrlId}::uuid`;
    return Prisma.sql`${owner}
      AND c.clicked_at >= ${range.from}::timestamptz
      AND c.clicked_at < ${range.to}::timestamptz`;
  }
}
