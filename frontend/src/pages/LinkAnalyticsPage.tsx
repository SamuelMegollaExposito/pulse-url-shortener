import {
  ArrowLeft,
  CalendarClock,
  ExternalLink,
  Globe,
  Laptop,
  MousePointerClick,
  QrCode,
  Smartphone,
  Tablet,
  Users,
} from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { BreakdownList } from '../components/charts/BreakdownList';
import { TimeSeriesChart } from '../components/charts/TimeSeriesChart';
import { CopyButton } from '../components/CopyButton';
import { KpiCard } from '../components/KpiCard';
import { LiveIndicator } from '../components/LiveIndicator';
import { QrModal } from '../components/QrModal';
import { RangeSelector } from '../components/RangeSelector';
import { StatusBadge } from '../components/StatusBadge';
import { Button, Card, CardHeader, ErrorMessage, Spinner } from '../components/ui';
import { countryName, formatDate, formatNumber } from '../lib/format';
import { useLink, useLinkAnalytics } from '../lib/queries';
import type { AnalyticsRange, Granularity } from '../lib/types';

const DEVICE_ICONS: Record<string, typeof Laptop> = {
  desktop: Laptop,
  mobile: Smartphone,
  tablet: Tablet,
};

/**
 * Detailed analytics of one link: KPIs, interactive time series and breakdowns by browser,
 * operating system, device, referrer and country.
 */
export function LinkAnalyticsPage() {
  const { id = '' } = useParams();
  const [range, setRange] = useState<AnalyticsRange>('14d');
  const [granularity, setGranularity] = useState<Granularity | undefined>(undefined);
  const [showQr, setShowQr] = useState(false);

  const linkQuery = useLink(id);
  const analytics = useLinkAnalytics(id, range, granularity);

  if (linkQuery.isPending) return <Spinner label="Loading link" />;
  if (linkQuery.error) return <ErrorMessage message={linkQuery.error.message} />;

  const link = linkQuery.data.link;
  const report = analytics.data;
  const effectiveGranularity = report?.range.granularity ?? 'day';

  return (
    <div className="space-y-6">
      <Link
        to="/"
        className="inline-flex items-center gap-1 text-sm font-medium text-ink-2 hover:text-ink"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Back to dashboard
      </Link>

      <Card>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-xl font-semibold tracking-tight text-ink">
                {link.title ?? `/${link.code}`}
              </h1>
              <StatusBadge status={link.status} />
            </div>
            <div className="mt-1 flex items-center gap-1 text-sm">
              <a
                href={link.shortUrl}
                target="_blank"
                rel="noreferrer"
                className="font-medium text-brand-600 hover:underline"
              >
                {link.shortUrl}
              </a>
              <CopyButton value={link.shortUrl} label="Copy short link" />
            </div>
            <a
              href={link.targetUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-1 inline-flex max-w-full items-center gap-1 truncate text-sm text-ink-2 hover:text-ink"
            >
              <ExternalLink className="size-3.5 shrink-0" aria-hidden />
              <span className="truncate">{link.targetUrl}</span>
            </a>
            <p className="mt-2 flex items-center gap-1 text-xs text-ink-2">
              <CalendarClock className="size-3.5" aria-hidden />
              Created {formatDate(link.createdAt)}
              {link.expiresAt && ` · expires ${formatDate(link.expiresAt)}`}
            </p>
          </div>
          <Button variant="secondary" onClick={() => setShowQr(true)}>
            <QrCode className="size-4" aria-hidden />
            QR code
          </Button>
        </div>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <LiveIndicator updatedAt={analytics.dataUpdatedAt} />
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Granularity"
            value={granularity ?? 'auto'}
            onChange={(event) =>
              setGranularity(
                event.target.value === 'auto' ? undefined : (event.target.value as Granularity),
              )
            }
            className="h-9 rounded-lg border border-hairline bg-white px-2 text-sm"
          >
            <option value="auto">Auto granularity</option>
            <option value="hour">Hourly</option>
            <option value="day">Daily</option>
          </select>
          <RangeSelector value={range} onChange={setRange} />
        </div>
      </div>

      {analytics.error && <ErrorMessage message={analytics.error.message} />}

      <div className="grid gap-4 sm:grid-cols-3">
        <KpiCard
          label="Clicks in range"
          icon={MousePointerClick}
          value={report ? formatNumber(report.summary.clicks) : '—'}
        />
        <KpiCard
          label="Unique visitors"
          icon={Users}
          value={report ? formatNumber(report.summary.uniqueVisitors) : '—'}
          hint={
            report && report.summary.clicks > 0
              ? `${(report.summary.clicks / Math.max(1, report.summary.uniqueVisitors)).toFixed(1)} clicks per visitor`
              : undefined
          }
        />
        <KpiCard
          label="All-time clicks"
          icon={Globe}
          value={formatNumber(link.clickCount)}
          hint="Since the link was created"
        />
      </div>

      <Card>
        <CardHeader title="Clicks over time" subtitle="Per period, UTC" />
        {report ? (
          <TimeSeriesChart data={report.timeseries} granularity={effectiveGranularity} />
        ) : (
          <Spinner />
        )}
      </Card>

      {report && (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <Card>
            <CardHeader title="Referrers" subtitle="Where visitors came from" />
            <BreakdownList items={report.breakdowns.referrers} />
          </Card>
          <Card>
            <CardHeader title="Countries" />
            <BreakdownList
              items={report.breakdowns.countries}
              renderLabel={(code) => (
                <>
                  <span
                    aria-hidden
                    className="inline-flex w-7 justify-center rounded bg-plane font-mono text-[11px] text-ink-2"
                  >
                    {code === 'ZZ' ? '··' : code}
                  </span>
                  {countryName(code)}
                </>
              )}
            />
          </Card>
          <Card>
            <CardHeader title="Devices" />
            <BreakdownList
              items={report.breakdowns.devices}
              renderLabel={(device) => {
                const Icon = DEVICE_ICONS[device] ?? Globe;
                return (
                  <>
                    <Icon className="size-4 text-ink-2" aria-hidden />
                    <span className="capitalize">{device}</span>
                  </>
                );
              }}
            />
          </Card>
          <Card>
            <CardHeader title="Browsers" />
            <BreakdownList items={report.breakdowns.browsers} />
          </Card>
          <Card>
            <CardHeader title="Operating systems" />
            <BreakdownList items={report.breakdowns.os} />
          </Card>
        </div>
      )}

      {showQr && <QrModal link={link} onClose={() => setShowQr(false)} />}
    </div>
  );
}
