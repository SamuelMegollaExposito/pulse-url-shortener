/** Bucket width of a time series. */
export type Granularity = 'hour' | 'day';

/** Dimensions that can be broken down. */
export type BreakdownDimension = 'browser' | 'os' | 'deviceType' | 'referrer' | 'country';

/** Selects the click events to aggregate: a single link or every link of a user. */
export type AnalyticsScope = { shortUrlId: string } | { userId: string };

/** Half-open time interval `[from, to)`. */
export interface TimeRange {
  from: Date;
  to: Date;
}

/** Aggregated totals. */
export interface ClickSummary {
  clicks: number;
  uniqueVisitors: number;
}

/** One time-series bucket (gaps are filled with zeroes). */
export interface TimeSeriesPoint extends ClickSummary {
  bucket: Date;
}

/** One row of a "top N" breakdown. */
export interface BreakdownItem {
  label: string;
  clicks: number;
}

/** Most clicked links of a user over a range. */
export interface TopLink {
  id: string;
  code: string;
  title: string | null;
  clicks: number;
}

/**
 * Read-side (query) port for analytics, kept separate from the write-side
 * {@link ClickEventRepository} (CQRS-lite).
 */
export interface AnalyticsRepository {
  /** Clicks and distinct visitors in the range. */
  getSummary(scope: AnalyticsScope, range: TimeRange): Promise<ClickSummary>;

  /** Gap-filled series aggregated with `date_trunc`. */
  getTimeSeries(
    scope: AnalyticsScope,
    range: TimeRange,
    granularity: Granularity,
  ): Promise<TimeSeriesPoint[]>;

  /** Top `limit` values of `dimension` by clicks. */
  getBreakdown(
    scope: AnalyticsScope,
    range: TimeRange,
    dimension: BreakdownDimension,
    limit: number,
  ): Promise<BreakdownItem[]>;

  /** Top `limit` links of a user by clicks in the range. */
  getTopLinks(userId: string, range: TimeRange, limit: number): Promise<TopLink[]>;
}
