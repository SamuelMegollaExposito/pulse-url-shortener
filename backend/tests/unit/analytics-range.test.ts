import { describe, expect, it } from 'vitest';
import { resolveRange } from '../../src/application/services/analytics.service.js';

const NOW = new Date('2026-12-15T15:42:10.000Z');

describe('resolveRange', () => {
  it('uses hourly buckets for the last 24 hours, aligned to the hour', () => {
    const range = resolveRange({ range: '24h' }, NOW);
    expect(range.granularity).toBe('hour');
    expect(range.from.toISOString()).toBe('2026-12-14T16:00:00.000Z');
    expect(range.to.getTime()).toBe(NOW.getTime() + 1);
  });

  it('uses daily buckets for multi-day ranges, aligned to UTC midnight', () => {
    const range = resolveRange({ range: '14d' }, NOW);
    expect(range.granularity).toBe('day');
    expect(range.from.toISOString()).toBe('2026-12-02T00:00:00.000Z');
  });

  it('supports an explicit hourly granularity over several days', () => {
    const range = resolveRange({ range: '7d', granularity: 'hour' }, NOW);
    expect(range.granularity).toBe('hour');
    const hours = (NOW.getTime() - range.from.getTime()) / 3_600_000;
    expect(Math.ceil(hours)).toBe(7 * 24);
  });
});
