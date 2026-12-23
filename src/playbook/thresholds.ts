import type { MetricKey } from '../types.js';

export interface Threshold {
  /** lower: smaller is better. higher: bigger is better. */
  direction: 'lower' | 'higher';
  /** Value that is still "good" (inclusive). */
  good: number;
  /** Value that is still "watch" (inclusive). Beyond this the status is "problem". */
  watch: number;
  unit: string;
}

/**
 * Default thresholds. These are rules of thumb for a typical active open-source project,
 * not universal truths: a 3-person hobby repo and a 300-person platform should not be judged alike.
 * Edit this file (or pass overrides to evaluate()) to fit your project.
 */
export const thresholds: Record<MetricKey, Threshold> = {
  issue_first_response: { direction: 'lower', good: 48, watch: 168, unit: 'hours' },
  pr_first_response: { direction: 'lower', good: 48, watch: 168, unit: 'hours' },
  pr_merge_time: { direction: 'lower', good: 168, watch: 504, unit: 'hours' },
  issue_close_rate: { direction: 'higher', good: 50, watch: 30, unit: '%' },
  new_contributors: { direction: 'higher', good: 5, watch: 1, unit: 'people / 90d' },
  release_cadence: { direction: 'lower', good: 45, watch: 120, unit: 'days since last release' },
  bus_factor: { direction: 'higher', good: 5, watch: 3, unit: 'people' },
  star_growth: { direction: 'higher', good: 2, watch: 0.5, unit: '% / 90d' },
};

export function statusFor(key: MetricKey, value: number, overrides?: Partial<Record<MetricKey, Threshold>>): 'good' | 'watch' | 'problem' {
  const t = overrides?.[key] ?? thresholds[key];
  if (t.direction === 'lower') return value <= t.good ? 'good' : value <= t.watch ? 'watch' : 'problem';
  return value >= t.good ? 'good' : value >= t.watch ? 'watch' : 'problem';
}
