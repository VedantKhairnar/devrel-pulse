import type { PullLite } from '../types.js';
import { hoursBetween, median, round } from '../util.js';

export interface PrMergeMetric {
  opened: number;
  merged: number;
  closedUnmerged: number;
  stillOpen: number;
  medianHoursToMerge: number | null;
  /** merged / (merged + closed without merge); null if nothing has been resolved. */
  mergeRatePct: number | null;
}

/** PR throughput for pull requests opened on/after `windowStart`. Bots excluded. */
export function computePrMerge(prs: PullLite[], windowStart: Date): PrMergeMetric {
  const inWindow = prs.filter((p) => new Date(p.createdAt) >= windowStart && !isBotPr(p));
  const merged = inWindow.filter((p) => p.mergedAt);
  const closedUnmerged = inWindow.filter((p) => p.closedAt && !p.mergedAt);
  const stillOpen = inWindow.filter((p) => !p.closedAt);
  const med = median(merged.map((p) => hoursBetween(p.createdAt, p.mergedAt as string)));
  const resolved = merged.length + closedUnmerged.length;
  return {
    opened: inWindow.length,
    merged: merged.length,
    closedUnmerged: closedUnmerged.length,
    stillOpen: stillOpen.length,
    medianHoursToMerge: med === null ? null : round(med, 1),
    mergeRatePct: resolved ? round((merged.length / resolved) * 100, 0) : null,
  };
}

function isBotPr(p: PullLite): boolean {
  return p.authorType === 'Bot' || /\[bot\]$/i.test(p.author);
}
