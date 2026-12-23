import type { ContributorLite } from '../types.js';
import { isBot } from '../util.js';

export interface BusFactorMetric {
  busFactor: number | null;
  contributorsConsidered: number;
  totalCommitsConsidered: number;
  topContributors: { login: string; contributions: number; sharePct: number }[];
}

/** Smallest number of contributors whose commits add up to at least `threshold` (default 50%). Bots excluded. */
export function computeBusFactor(contributors: ContributorLite[], threshold = 0.5): BusFactorMetric {
  const people = contributors
    .filter((c) => !isBot(c.login, c.type))
    .sort((a, b) => b.contributions - a.contributions);
  const total = people.reduce((s, c) => s + c.contributions, 0);
  const top = people.slice(0, 5).map((c) => ({
    login: c.login,
    contributions: c.contributions,
    sharePct: total ? Math.round((c.contributions / total) * 100) : 0,
  }));
  if (total === 0) return { busFactor: null, contributorsConsidered: 0, totalCommitsConsidered: 0, topContributors: [] };
  let acc = 0;
  let n = 0;
  for (const c of people) {
    acc += c.contributions;
    n++;
    if (acc / total >= threshold) break;
  }
  return { busFactor: n, contributorsConsidered: people.length, totalCommitsConsidered: total, topContributors: top };
}
