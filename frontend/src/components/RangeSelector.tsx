import type { AnalyticsRange } from '../lib/types';

const RANGES: { value: AnalyticsRange; label: string }[] = [
  { value: '24h', label: '24h' },
  { value: '7d', label: '7 days' },
  { value: '14d', label: '14 days' },
  { value: '30d', label: '30 days' },
];

/** Segmented control for the reporting window (one filter row above the charts). */
export function RangeSelector({
  value,
  onChange,
}: {
  value: AnalyticsRange;
  onChange: (range: AnalyticsRange) => void;
}) {
  return (
    <div
      role="radiogroup"
      aria-label="Time range"
      className="inline-flex rounded-lg border border-hairline bg-white p-0.5"
    >
      {RANGES.map((range) => (
        <button
          key={range.value}
          role="radio"
          aria-checked={value === range.value}
          onClick={() => onChange(range.value)}
          className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
            value === range.value ? 'bg-brand-500 text-white' : 'text-ink-2 hover:text-ink'
          }`}
        >
          {range.label}
        </button>
      ))}
    </div>
  );
}
