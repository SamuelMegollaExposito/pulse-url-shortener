import { BarChart3, ChevronLeft, ChevronRight, Power, QrCode, Search, Trash2 } from 'lucide-react';
import { useDeferredValue, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { formatDate, formatNumber, truncate } from '../lib/format';
import { useDeleteLink, useLinks, useUpdateLink } from '../lib/queries';
import type { Link } from '../lib/types';
import { CopyButton } from './CopyButton';
import { QrModal } from './QrModal';
import { StatusBadge } from './StatusBadge';
import { Button, Card, CardHeader, ErrorMessage, Spinner } from './ui';

const PAGE_SIZE = 8;

/**
 * Paginated, searchable table of the user's links with copy, QR, analytics, enable/disable and
 * delete actions.
 */
export function LinksTable() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [qrLink, setQrLink] = useState<Link | null>(null);

  const links = useLinks(page, PAGE_SIZE, deferredSearch);
  const updateLink = useUpdateLink();
  const deleteLink = useDeleteLink();

  const toggle = (link: Link) =>
    updateLink.mutate({ id: link.id, payload: { isActive: !link.isActive } });

  const remove = (link: Link) => {
    if (
      window.confirm(`Delete ${link.shortUrl} and all of its analytics? This cannot be undone.`)
    ) {
      deleteLink.mutate(link.id);
    }
  };

  const data = links.data;

  return (
    <Card className="p-0">
      <div className="p-5 pb-0">
        <CardHeader
          title="Your links"
          subtitle={data ? `${formatNumber(data.total)} links` : undefined}
          actions={
            <label className="relative block w-full sm:w-64">
              <span className="sr-only">Search links</span>
              <Search
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-2"
                aria-hidden
              />
              <input
                type="search"
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(1);
                }}
                placeholder="Search code, title or URL"
                className="h-9 w-full rounded-lg border border-hairline bg-white pr-3 pl-9 text-sm focus:border-brand-500 focus:outline-none"
              />
            </label>
          }
        />
      </div>

      {links.isPending && <Spinner label="Loading links" />}
      {links.error && (
        <div className="p-5">
          <ErrorMessage message={links.error.message} />
        </div>
      )}

      {data && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="border-y border-hairline bg-plane text-left text-xs tracking-wide text-ink-2 uppercase">
              <tr>
                <th className="px-5 py-2.5 font-medium">Short link</th>
                <th className="px-3 py-2.5 font-medium">Destination</th>
                <th className="px-3 py-2.5 font-medium">Status</th>
                <th className="px-3 py-2.5 text-right font-medium">Clicks</th>
                <th className="px-3 py-2.5 font-medium">Created</th>
                <th className="px-5 py-2.5 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {data.items.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-ink-2">
                    {search
                      ? 'No links match your search.'
                      : 'No links yet — shorten your first URL above.'}
                  </td>
                </tr>
              )}
              {data.items.map((link) => (
                <tr
                  key={link.id}
                  className="border-b border-hairline last:border-0 hover:bg-plane/60"
                >
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-1">
                      <div className="min-w-0">
                        <RouterLink
                          to={`/links/${link.id}`}
                          className="block truncate font-medium text-ink hover:text-brand-600"
                        >
                          {link.title ?? link.code}
                        </RouterLink>
                        <span className="font-mono text-xs text-brand-600">/{link.code}</span>
                      </div>
                      <CopyButton value={link.shortUrl} label="Copy short link" />
                    </div>
                  </td>
                  <td className="px-3 py-3 text-ink-2" title={link.targetUrl}>
                    {truncate(link.targetUrl.replace(/^https?:\/\//, ''), 38)}
                  </td>
                  <td className="px-3 py-3">
                    <StatusBadge status={link.status} />
                  </td>
                  <td className="px-3 py-3 text-right font-medium tabular-nums">
                    {formatNumber(link.clickCount)}
                  </td>
                  <td className="px-3 py-3 whitespace-nowrap text-ink-2">
                    {formatDate(link.createdAt)}
                  </td>
                  <td className="px-5 py-3">
                    <div className="flex justify-end gap-0.5">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setQrLink(link)}
                        title="QR code"
                      >
                        <QrCode className="size-4" aria-hidden />
                        <span className="sr-only">Show QR code</span>
                      </Button>
                      <RouterLink
                        to={`/links/${link.id}`}
                        className="inline-flex h-8 items-center rounded-lg px-2.5 text-ink-2 hover:bg-black/5 hover:text-ink"
                        title="Analytics"
                      >
                        <BarChart3 className="size-4" aria-hidden />
                        <span className="sr-only">Open analytics</span>
                      </RouterLink>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => toggle(link)}
                        title={link.isActive ? 'Disable' : 'Enable'}
                      >
                        <Power
                          className={`size-4 ${link.isActive ? 'text-green-700' : ''}`}
                          aria-hidden
                        />
                        <span className="sr-only">
                          {link.isActive ? 'Disable link' : 'Enable link'}
                        </span>
                      </Button>
                      <Button
                        variant="danger"
                        size="sm"
                        onClick={() => remove(link)}
                        title="Delete"
                      >
                        <Trash2 className="size-4" aria-hidden />
                        <span className="sr-only">Delete link</span>
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {data && data.totalPages > 1 && (
        <div className="flex items-center justify-between border-t border-hairline px-5 py-3 text-sm text-ink-2">
          <span>
            Page {data.page} of {data.totalPages}
          </span>
          <div className="flex gap-1">
            <Button
              variant="secondary"
              size="sm"
              disabled={page <= 1}
              onClick={() => setPage(page - 1)}
            >
              <ChevronLeft className="size-4" aria-hidden />
              Previous
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={page >= data.totalPages}
              onClick={() => setPage(page + 1)}
            >
              Next
              <ChevronRight className="size-4" aria-hidden />
            </Button>
          </div>
        </div>
      )}

      {qrLink && <QrModal link={qrLink} onClose={() => setQrLink(null)} />}
    </Card>
  );
}
