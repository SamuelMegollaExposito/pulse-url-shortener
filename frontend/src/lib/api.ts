import type {
  AnalyticsRange,
  AuthResponse,
  CreateLinkPayload,
  Granularity,
  Link,
  LinkAnalytics,
  LinkPage,
  OverviewAnalytics,
  UpdateLinkPayload,
  User,
} from './types';

/** Error raised for every non-2xx API response, carrying the backend error envelope. */
export class ApiError extends Error {
  /**
   * @param status - HTTP status code.
   * @param code - Machine-readable error code (e.g. `CODE_TAKEN`).
   * @param message - Human readable message, safe to display.
   */
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

const TOKEN_KEY = 'pulse.accessToken';

/** Persistence of the JWT access token. */
export const tokenStore = {
  get: (): string | null => localStorage.getItem(TOKEN_KEY),
  set: (token: string): void => localStorage.setItem(TOKEN_KEY, token),
  clear: (): void => localStorage.removeItem(TOKEN_KEY),
};

let unauthorizedHandler: (() => void) | null = null;

/**
 * Registers a callback fired when an authenticated request is rejected with `401`
 * (expired or revoked token), so the UI can sign the user out.
 *
 * @param handler - Callback, or `null` to unregister.
 */
export function onUnauthorized(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  query?: Record<string, string | number | undefined>;
}

/**
 * Typed `fetch` wrapper for the `/api/v1` REST API.
 *
 * @param path - Path relative to `/api/v1`.
 * @param options - Method, JSON body and query parameters.
 * @returns The parsed JSON body (or `undefined` for `204 No Content`).
 * @throws {ApiError} For any non-2xx response.
 */
async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const url = new URL(`/api/v1${path}`, window.location.origin);
  for (const [key, value] of Object.entries(options.query ?? {})) {
    if (value !== undefined && value !== '') url.searchParams.set(key, String(value));
  }

  const token = tokenStore.get();
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;

  const response = await fetch(url, {
    method: options.method ?? 'GET',
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });

  if (response.status === 204) return undefined as T;
  const data: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const envelope = (data as { error?: { code?: string; message?: string; details?: unknown } })
      ?.error;
    if (response.status === 401 && token) unauthorizedHandler?.();

    let message = envelope?.message ?? response.statusText;
    const details = envelope?.details;
    if (Array.isArray(details) && details[0]?.message) {
      message = `${details[0].path ? `${details[0].path}: ` : ''}${details[0].message}`;
    }
    if (response.status === 429) {
      message = `Too many requests. Try again in ${response.headers.get('Retry-After') ?? 'a few'} s.`;
    }
    throw new ApiError(response.status, envelope?.code ?? 'HTTP_ERROR', message);
  }
  return data as T;
}

/** REST API client. */
export const api = {
  register: (body: { email: string; name: string; password: string }) =>
    request<AuthResponse>('/auth/register', { method: 'POST', body }),
  login: (body: { email: string; password: string }) =>
    request<AuthResponse>('/auth/login', { method: 'POST', body }),
  me: () => request<{ user: User }>('/auth/me'),

  listLinks: (query: { page: number; pageSize: number; search?: string }) =>
    request<LinkPage>('/links', { query }),
  getLink: (id: string) => request<{ link: Link }>(`/links/${id}`),
  createLink: (body: CreateLinkPayload) =>
    request<{ link: Link }>('/links', { method: 'POST', body }),
  updateLink: (id: string, body: UpdateLinkPayload) =>
    request<{ link: Link }>(`/links/${id}`, { method: 'PATCH', body }),
  deleteLink: (id: string) => request<void>(`/links/${id}`, { method: 'DELETE' }),

  linkAnalytics: (id: string, range: AnalyticsRange, granularity?: Granularity) =>
    request<LinkAnalytics>(`/links/${id}/analytics`, { query: { range, granularity } }),
  overview: (range: AnalyticsRange) =>
    request<OverviewAnalytics>('/analytics/overview', { query: { range } }),
};
