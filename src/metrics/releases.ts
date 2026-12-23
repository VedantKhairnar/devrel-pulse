import type { ReleaseLite } from '../types.js';
import { DAY, daysBetween, median, round } from '../util.js';

export interface ReleaseMetric {
  total: number;
  last365d: number;
  daysSinceLast: number | null;
  medianIntervalDays: number | null;
  lastTag: string | null;
  lastPublishedAt: string | null;
}

/** Published (non-draft, non-prerelease) releases only. Interval uses the 20 most recent. */
export function computeReleaseCadence(releases: ReleaseLite[], now: Date): ReleaseMetric {
  const stable = releases
    .filter((r) => !r.draft && !r.prerelease)
    .sort((a, b) => +new Date(b.publishedAt) - +new Date(a.publishedAt));
  const recent = stable.slice(0, 20);
  const gaps: number[] = [];
  for (let i = 0; i < recent.length - 1; i++) {
    gaps.push(daysBetween((recent[i + 1] as ReleaseLite).publishedAt, (recent[i] as ReleaseLite).publishedAt));
  }
  const med = median(gaps);
  const last = stable[0];
  return {
    total: stable.length,
    last365d: stable.filter((r) => now.getTime() - new Date(r.publishedAt).getTime() <= 365 * DAY).length,
    daysSinceLast: last ? round(daysBetween(last.publishedAt, now), 0) : null,
    medianIntervalDays: med === null ? null : round(med, 1),
    lastTag: last?.tag ?? null,
    lastPublishedAt: last?.publishedAt ?? null,
  };
}
