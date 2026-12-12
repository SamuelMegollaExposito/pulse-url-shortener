import { Table2, TrendingUp } from 'lucide-react';
import { useId, useState } from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatBucket, formatNumber } from '../../lib/format';
import type { Granularity, TimeSeriesPoint } from '../../lib/types';
import { CHART } from './theme';

const SERIES = [
  { key: 'clicks', label: 'Clicks', color: CHART.clicks },
  { key: 'uniqueVisitors', label: 'Unique visitors', color: CHART.unique },
] as const;

/**
 * Clicks (area) and unique visitors (line) over time on a single shared axis — both are counts
 * of the same unit, so one y-scale is honest. Ships with a legend, a crosshair tooltip and a
 * table view toggle for accessibility.
 *
 * @param props.data - Gap-filled buckets from the API.
 * @param props.granularity - Bucket width (controls tick formatting).
 */
export function TimeSeriesChart({
  data,
  granularity,
}: {
  data: TimeSeriesPoint[];
  granularity: Granularity;
}) {
  const [view, setView] = useState<'chart' | 'table'>('chart');
  const gradientId = useId();

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <ul className="flex items-center gap-4 text-sm text-ink-2" aria-label="Legend">
          {SERIES.map((series) => (
            <li key={series.key} className="flex items-center gap-1.5">
              <span
                className="inline-block h-0.5 w-4 rounded-full"
                style={{ backgroundColor: series.color, height: 3 }}
                aria-hidden
              />
              {series.label}
            </li>
          ))}
        </ul>
        <button
          onClick={() => setView(view === 'chart' ? 'table' : 'chart')}
          className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-ink-2 hover:bg-black/5"
        >
          {view === 'chart' ? (
            <Table2 className="size-3.5" aria-hidden />
          ) : (
            <TrendingUp className="size-3.5" aria-hidden />
          )}
          {view === 'chart' ? 'Table view' : 'Chart view'}
        </button>
      </div>

      {view === 'chart' ? (
        <div className="h-72" role="img" aria-label="Clicks and unique visitors over time">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={CHART.clicks} stopOpacity={0.22} />
                  <stop offset="100%" stopColor={CHART.clicks} stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke={CHART.grid} />
              <XAxis
                dataKey="bucket"
                tickFormatter={(value: string) => formatBucket(value, granularity)}
                tick={{ fill: CHART.ink2, fontSize: 12 }}
                axisLine={{ stroke: CHART.axis }}
                tickLine={false}
                minTickGap={28}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fill: CHART.ink2, fontSize: 12 }}
                axisLine={false}
                tickLine={false}
                width={48}
              />
              <Tooltip
                cursor={{ stroke: CHART.axis, strokeWidth: 1 }}
                content={({ active, payload, label }) => (
                  <ChartTooltip
                    active={active}
                    payload={payload}
                    label={label}
                    granularity={granularity}
                  />
                )}
              />
              <Area
                type="monotone"
                dataKey="clicks"
                name="Clicks"
                stroke={CHART.clicks}
                strokeWidth={2}
                fill={`url(#${gradientId})`}
                // Live polling replaces the data every few seconds; re-animating would flicker.
                isAnimationActive={false}
                activeDot={{ r: 5, stroke: CHART.surface, strokeWidth: 2 }}
              />
              <Line
                type="monotone"
                dataKey="uniqueVisitors"
                name="Unique visitors"
                stroke={CHART.unique}
                strokeWidth={2}
                dot={false}
                isAnimationActive={false}
                activeDot={{ r: 5, stroke: CHART.surface, strokeWidth: 2 }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <div className="max-h-72 overflow-auto rounded-lg border border-hairline">
          <table className="w-full text-sm tabular-nums">
            <thead className="sticky top-0 bg-plane text-left text-ink-2">
              <tr>
                <th className="px-3 py-2 font-medium">Period</th>
                <th className="px-3 py-2 text-right font-medium">Clicks</th>
                <th className="px-3 py-2 text-right font-medium">Unique visitors</th>
              </tr>
            </thead>
            <tbody>
              {data.map((point) => (
                <tr key={point.bucket} className="border-t border-hairline">
                  <td className="px-3 py-1.5">{formatBucket(point.bucket, granularity, true)}</td>
                  <td className="px-3 py-1.5 text-right">{formatNumber(point.clicks)}</td>
                  <td className="px-3 py-1.5 text-right">{formatNumber(point.uniqueVisitors)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** Minimal subset of Recharts' tooltip props used by {@link ChartTooltip}. */
interface ChartTooltipProps {
  active?: boolean;
  payload?: ReadonlyArray<{ dataKey?: unknown; value?: unknown }>;
  label?: unknown;
  granularity: Granularity;
}

function ChartTooltip({ active, payload, label, granularity }: ChartTooltipProps) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-black/10 bg-white px-3 py-2 text-sm shadow-lg">
      <p className="mb-1 font-medium text-ink">{formatBucket(String(label), granularity, true)}</p>
      {SERIES.map((series) => {
        const entry = payload.find((item) => item.dataKey === series.key);
        return (
          <p key={series.key} className="flex items-center gap-2 text-ink-2">
            <span
              className="inline-block size-2 rounded-full"
              style={{ backgroundColor: series.color }}
              aria-hidden
            />
            {series.label}
            <span className="ml-auto pl-4 font-medium tabular-nums text-ink">
              {formatNumber(Number(entry?.value ?? 0))}
            </span>
          </p>
        );
      })}
    </div>
  );
}
