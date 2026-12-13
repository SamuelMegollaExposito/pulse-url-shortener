import { Link2, MousePointerClick, TrendingUp, Users } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { BreakdownList } from '../components/charts/BreakdownList';
import { TimeSeriesChart } from '../components/charts/TimeSeriesChart';
import { CreateLinkForm } from '../components/CreateLinkForm';
import { KpiCard } from '../components/KpiCard';
import { LinksTable } from '../components/LinksTable';
import { LiveIndicator } from '../components/LiveIndicator';
import { RangeSelector } from '../components/RangeSelector';
import { Card, CardHeader, ErrorMessage, Spinner } from '../components/ui';
import { formatNumber } from '../lib/format';
import { useLinks, useOverview } from '../lib/queries';
import type { AnalyticsRange } from '../lib/types';

const RANGE_LABEL: Record<AnalyticsRange, string> = {
  '24h': 'last 24 hours',
  '7d': 'last 7 days',
  '14d': 'last 14 days',
  '30d': 'last 30 days',
};

/**
 * Home dashboard: account KPIs, traffic over time, top links and referrers, the link creator and
 * the links table.
 */
export function DashboardPage() {
  const [range, setRange] = useState<AnalyticsRange>('14d');
  const overview = useOverview(range);
  const linkCount = useLinks(1, 1, '').data?.total;

  const data = overview.data;
  const buckets = data?.timeseries.length ?? 1;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">Dashboard</h1>
          <div className="mt-1 flex items-center gap-3 text-sm text-ink-2">
            <span>Performance across all your links, {RANGE_LABEL[range]}.</span>
            <LiveIndicator updatedAt={overview.dataUpdatedAt} />
          </div>
        </div>
        <RangeSelector value={range} onChange={setRange} />
      </div>

      {overview.error && <ErrorMessage message={overview.error.message} />}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Total clicks"
          icon={MousePointerClick}
          value={data ? formatNumber(data.summary.clicks) : '—'}
          hint={RANGE_LABEL[range]}
        />
        <KpiCard
          label="Unique visitors"
          icon={Users}
          value={data ? formatNumber(data.summary.uniqueVisitors) : '—'}
          hint="Distinct anonymized networks"
        />
        <KpiCard
          label={`Avg. clicks / ${data?.range.granularity ?? 'day'}`}
          icon={TrendingUp}
          value={data ? formatNumber(Math.round(data.summary.clicks / buckets)) : '—'}
        />
        <KpiCard
          label="Links"
          icon={Link2}
          value={linkCount === undefined ? '—' : formatNumber(linkCount)}
          hint="Created in this account"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Traffic" subtitle="Clicks and unique visitors per period (UTC)" />
          {data ? (
            <TimeSeriesChart data={data.timeseries} granularity={data.range.granularity} />
          ) : (
            <Spinner />
          )}
        </Card>
        <div className="space-y-4">
          <Card>
            <CardHeader title="Top links" />
            {data && data.topLinks.length === 0 && (
              <p className="text-sm text-ink-2">No clicks in this period.</p>
            )}
            <ol className="space-y-2.5">
              {data?.topLinks.map((link, index) => (
                <li key={link.id} className="flex items-center gap-3 text-sm">
                  <span className="w-4 text-ink-2 tabular-nums">{index + 1}</span>
                  <Link
                    to={`/links/${link.id}`}
                    className="min-w-0 flex-1 truncate font-medium text-ink hover:text-brand-600"
                  >
                    {link.title ?? `/${link.code}`}
                  </Link>
                  <span className="tabular-nums text-ink">{formatNumber(link.clicks)}</span>
                </li>
              ))}
            </ol>
          </Card>
          <Card>
            <CardHeader title="Top referrers" />
            {data ? <BreakdownList items={data.referrers} /> : <Spinner />}
          </Card>
        </div>
      </div>

      <CreateLinkForm />
      <LinksTable />
    </div>
  );
}
