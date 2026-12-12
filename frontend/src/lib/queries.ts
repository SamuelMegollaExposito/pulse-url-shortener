import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api';
import type { AnalyticsRange, CreateLinkPayload, Granularity, UpdateLinkPayload } from './types';

/**
 * Polling interval of analytics queries. Click events reach PostgreSQL within ~1–2 s through
 * the Redis Streams worker, so a 10 s refresh makes dashboards feel live without hammering
 * the API (refetching also pauses while the tab is hidden).
 */
export const LIVE_REFRESH_MS = 10_000;

/** Query-key factory: one place defines the cache layout (and what to invalidate). */
export const queryKeys = {
  links: (page: number, pageSize: number, search: string) =>
    ['links', { page, pageSize, search }] as const,
  link: (id: string) => ['link', id] as const,
  overview: (range: AnalyticsRange) => ['overview', range] as const,
  linkAnalytics: (id: string, range: AnalyticsRange, granularity?: Granularity) =>
    ['link-analytics', id, range, granularity ?? 'auto'] as const,
};

/** Paginated, searchable list of the current user's links. */
export function useLinks(page: number, pageSize: number, search: string) {
  return useQuery({
    queryKey: queryKeys.links(page, pageSize, search),
    queryFn: () => api.listLinks({ page, pageSize, search: search || undefined }),
    placeholderData: keepPreviousData,
    refetchInterval: LIVE_REFRESH_MS,
  });
}

/** A single link. */
export function useLink(id: string) {
  return useQuery({ queryKey: queryKeys.link(id), queryFn: () => api.getLink(id) });
}

/** Account-wide KPIs, refreshed live. */
export function useOverview(range: AnalyticsRange) {
  return useQuery({
    queryKey: queryKeys.overview(range),
    queryFn: () => api.overview(range),
    placeholderData: keepPreviousData,
    refetchInterval: LIVE_REFRESH_MS,
  });
}

/** Full report of one link, refreshed live. */
export function useLinkAnalytics(id: string, range: AnalyticsRange, granularity?: Granularity) {
  return useQuery({
    queryKey: queryKeys.linkAnalytics(id, range, granularity),
    queryFn: () => api.linkAnalytics(id, range, granularity),
    placeholderData: keepPreviousData,
    refetchInterval: LIVE_REFRESH_MS,
  });
}

/** Invalidates every query that depends on the set of links. */
function useInvalidateLinks() {
  const client = useQueryClient();
  return () =>
    Promise.all([
      client.invalidateQueries({ queryKey: ['links'] }),
      client.invalidateQueries({ queryKey: ['link'] }),
      client.invalidateQueries({ queryKey: ['overview'] }),
    ]);
}

export function useCreateLink() {
  const invalidate = useInvalidateLinks();
  return useMutation({
    mutationFn: (payload: CreateLinkPayload) => api.createLink(payload),
    onSuccess: invalidate,
  });
}

export function useUpdateLink() {
  const invalidate = useInvalidateLinks();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateLinkPayload }) =>
      api.updateLink(id, payload),
    onSuccess: invalidate,
  });
}

export function useDeleteLink() {
  const invalidate = useInvalidateLinks();
  return useMutation({ mutationFn: (id: string) => api.deleteLink(id), onSuccess: invalidate });
}
