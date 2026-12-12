import type { Granularity } from './types';

const integer = new Intl.NumberFormat('en-US');
const regionNames = new Intl.DisplayNames(['en'], { type: 'region' });

/** @returns `1234567` → `"1,234,567"`. */
export function formatNumber(value: number): string {
  return integer.format(value);
}

/** @returns Percentage with one decimal, e.g. `"42.5%"`; `"0%"` when `total` is 0. */
export function formatPercent(value: number, total: number): string {
  if (total === 0) return '0%';
  return `${((value / total) * 100).toFixed(1).replace(/\.0$/, '')}%`;
}

/** @returns `"Dec 15, 2026"`. */
export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

/**
 * Formats a time-series bucket for axis ticks and tooltips (UTC, like the backend buckets).
 *
 * @param iso - Bucket start.
 * @param granularity - Bucket width.
 * @param long - Include the weekday (tooltips) or not (axis ticks).
 */
export function formatBucket(iso: string, granularity: Granularity, long = false): string {
  const date = new Date(iso);
  if (granularity === 'hour') {
    const time = date.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'UTC',
    });
    if (!long) return time;
    const day = date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    });
    return `${day}, ${time} UTC`;
  }
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(long ? { weekday: 'short' } : {}),
    timeZone: 'UTC',
  });
}

/**
 * @param code - ISO 3166-1 alpha-2 code (`ZZ` = unknown).
 * @returns Flag emoji built from regional indicator symbols.
 */
export function countryFlag(code: string): string {
  if (!/^[A-Z]{2}$/.test(code) || code === 'ZZ') return '🌐';
  return String.fromCodePoint(...[...code].map((char) => 0x1f1e6 + char.charCodeAt(0) - 65));
}

/** @returns English country name, or `"Unknown"`. */
export function countryName(code: string): string {
  if (code === 'ZZ') return 'Unknown';
  try {
    return regionNames.of(code) ?? code;
  } catch {
    return code;
  }
}

/** @returns `"https://example.com/very/long…"` truncated to `max` characters. */
export function truncate(value: string, max = 48): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}
