import type { StarPoint, StarSample } from '../types.js';
import { DAY, round } from '../util.js';

/** Turn sampled stargazer positions into a sorted cumulative curve (one point per distinct time). */
export function buildStarCurve(samples: StarSample[], totalStars: number, now: Date, repoCreatedAt?: string): StarPoint[] {
  const pts = samples
    .map((s) => ({ date: s.starredAt, stars: s.index }))
    .sort((a, b) => +new Date(a.date) - +new Date(b.date) || a.stars - b.stars);
  const curve: StarPoint[] = [];
  if (repoCreatedAt && pts.length && +new Date(repoCreatedAt) < +new Date((pts[0] as StarPoint).date)) {
    curve.push({ date: repoCreatedAt, stars: 0 });
  }
  curve.push(...pts);
  // Anchor the end of the curve at the current total so recent growth can be estimated.
  const last = curve[curve.length - 1];
  if (last && totalStars >= last.stars) curve.push({ date: now.toISOString(), stars: totalStars });
  return curve;
}

/** Linear interpolation of the cumulative star count at a date. Returns null outside the curve. */
export function starsAt(curve: StarPoint[], date: Date): number | null {
  if (curve.length < 2) return null;
  const t = date.getTime();
  const first = curve[0] as StarPoint;
  const last = curve[curve.length - 1] as StarPoint;
  if (t < new Date(first.date).getTime()) return null;
  if (t >= new Date(last.date).getTime()) return last.stars;
  for (let i = 1; i < curve.length; i++) {
    const a = curve[i - 1] as StarPoint;
    const b = curve[i] as StarPoint;
    const ta = new Date(a.date).getTime();
    const tb = new Date(b.date).getTime();
    if (t >= ta && t <= tb) {
      if (tb === ta) return b.stars;
      return a.stars + ((b.stars - a.stars) * (t - ta)) / (tb - ta);
    }
  }
  return null;
}

export interface StarGrowthMetric {
  totalStars: number;
  gain30d: number | null;
  gain90d: number | null;
  /** 90-day gain as a percentage of the star count 90 days ago. */
  growth90dPct: number | null;
  sampledPoints: number;
  estimated: true;
}

/** Star gain over the last 30/90 days, estimated by interpolating the sampled curve. */
export function computeStarGrowth(curve: StarPoint[], totalStars: number, now: Date, sampledPoints = curve.length): StarGrowthMetric {
  const at30 = starsAt(curve, new Date(now.getTime() - 30 * DAY));
  const at90 = starsAt(curve, new Date(now.getTime() - 90 * DAY));
  return {
    totalStars,
    gain30d: at30 === null ? null : Math.round(totalStars - at30),
    gain90d: at90 === null ? null : Math.round(totalStars - at90),
    growth90dPct: at90 === null || at90 <= 0 ? null : round(((totalStars - at90) / at90) * 100, 1),
    sampledPoints,
    estimated: true,
  };
}

/** Pick evenly spaced page numbers (1-based) from 1..lastPage, always including the first and last. */
export function samplePages(lastPage: number, maxPages: number): number[] {
  if (lastPage <= maxPages) return Array.from({ length: lastPage }, (_, i) => i + 1);
  const pages = new Set<number>();
  for (let i = 0; i < maxPages; i++) pages.add(1 + Math.round((i * (lastPage - 1)) / (maxPages - 1)));
  return [...pages].sort((a, b) => a - b);
}
