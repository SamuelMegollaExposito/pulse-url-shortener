/**
 * API contract types, mirroring the backend response DTOs.
 * Dates travel as ISO-8601 strings.
 */

export interface User {
  id: string;
  email: string;
  name: string;
  createdAt: string;
}

export interface AuthResponse {
  token: string;
  user: User;
}

export type LinkStatus = 'active' | 'disabled' | 'expired';

export interface Link {
  id: string;
  code: string;
  shortUrl: string;
  targetUrl: string;
  title: string | null;
  isCustom: boolean;
  isActive: boolean;
  status: LinkStatus;
  expiresAt: string | null;
  clickCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface LinkPage {
  items: Link[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface CreateLinkPayload {
  targetUrl: string;
  customCode?: string;
  title?: string;
  expiresAt?: string;
}

export interface UpdateLinkPayload {
  targetUrl?: string;
  title?: string | null;
  isActive?: boolean;
  expiresAt?: string | null;
}

export type AnalyticsRange = '24h' | '7d' | '14d' | '30d';
export type Granularity = 'hour' | 'day';

export interface ClickSummary {
  clicks: number;
  uniqueVisitors: number;
}

export interface TimeSeriesPoint extends ClickSummary {
  bucket: string;
}

export interface BreakdownItem {
  label: string;
  clicks: number;
}

export interface ResolvedRange {
  range: AnalyticsRange;
  granularity: Granularity;
  from: string;
  to: string;
}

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

export interface TopLink {
  id: string;
  code: string;
  title: string | null;
  clicks: number;
}

export interface OverviewAnalytics {
  range: ResolvedRange;
  summary: ClickSummary;
  timeseries: TimeSeriesPoint[];
  topLinks: TopLink[];
  referrers: BreakdownItem[];
}
