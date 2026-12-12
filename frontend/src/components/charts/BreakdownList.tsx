import type { ReactNode } from 'react';
import { formatNumber, formatPercent } from '../../lib/format';
import type { BreakdownItem } from '../../lib/types';
import { CHART } from './theme';

interface BreakdownListProps {
  items: BreakdownItem[];
  /** Optional decoration rendered before the label (icon, flag...). */
  renderLabel?: (label: string) => ReactNode;
  emptyLabel?: string;
}

/**
 * Ranked horizontal bars for a categorical breakdown (top N by clicks).
 *
 * @description Magnitude comparison across categories reads best as aligned bars sorted by
 * value — far more precise than a pie. Every bar is one hue (it is the same metric), labels and
 * values use text inks, and each row exposes its exact value on hover.
 */
export function BreakdownList({
  items,
  renderLabel,
  emptyLabel = 'No data yet',
}: BreakdownListProps) {
  if (items.length === 0) {
    return <p className="py-6 text-center text-sm text-ink-2">{emptyLabel}</p>;
  }
  const total = items.reduce((sum, item) => sum + item.clicks, 0);
  const max = Math.max(...items.map((item) => item.clicks));

  return (
    <ul className="space-y-3">
      {items.map((item) => (
        <li
          key={item.label}
          className="group rounded-md"
          title={`${item.label}: ${formatNumber(item.clicks)} clicks (${formatPercent(item.clicks, total)})`}
        >
          <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
            <span className="flex min-w-0 items-center gap-2 truncate text-ink">
              {renderLabel ? renderLabel(item.label) : item.label}
            </span>
            <span className="shrink-0 tabular-nums text-ink">
              {formatNumber(item.clicks)}
              <span className="ml-1.5 text-xs text-ink-2">{formatPercent(item.clicks, total)}</span>
            </span>
          </div>
          <div className="h-2 rounded-full bg-plane">
            <div
              className="h-2 rounded-full transition-[width] duration-500 group-hover:opacity-80"
              style={{
                width: `${Math.max(2, (item.clicks / max) * 100)}%`,
                backgroundColor: CHART.clicks,
              }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
