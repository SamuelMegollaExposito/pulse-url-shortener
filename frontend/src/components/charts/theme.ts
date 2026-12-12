/**
 * Chart color roles (validated reference palette, light mode).
 *
 * Categorical slots are assigned in fixed order and follow the *entity* (metric), never its
 * rank: clicks are always slot 1 (blue), unique visitors always slot 2 (orange). Orange sits
 * below 3:1 contrast on white, so its series always ships with a legend, tooltip values and a
 * table view (the "relief rule").
 */
export const CHART = {
  clicks: '#257de0',
  unique: '#f47230',
  grid: '#e7e7e7',
  axis: '#c2c2c2',
  ink: '#191919',
  ink2: '#666666',
  surface: '#ffffff',
} as const;
