import type { PullLite } from '../types.js';
import { isBot } from '../util.js';

export interface FunnelMetric {
  /** People who opened a PR in the window. */
  firstTime: number;
  returning: number;
  core: number;
  total: number;
  /** returning / (firstTime + returning): are outside contributors coming back? null if no outsiders. */
  returningSharePct: number | null;
}

const CORE = new Set(['OWNER', 'MEMBER', 'COLLABORATOR']);
const FIRST = new Set(['FIRST_TIME_CONTRIBUTOR', 'FIRST_TIMER']);

/**
 * Contributor funnel from PR authors in the window.
 * core = owner/member/collaborator, first-time = GitHub's first-time labels,
 * returning = any other outside contributor. Each person is counted once, in their highest tier
 * seen in the window (core > returning > first-time). Bots excluded.
 */
export function computeFunnel(prs: PullLite[], windowStart: Date): FunnelMetric {
  const tier = new Map<string, 'core' | 'returning' | 'first'>();
  const rank = { first: 0, returning: 1, core: 2 } as const;
  for (const p of prs) {
    if (new Date(p.createdAt) < windowStart || isBot(p.author, p.authorType)) continue;
    const t = CORE.has(p.association) ? 'core' : FIRST.has(p.association) ? 'first' : 'returning';
    const prev = tier.get(p.author);
    if (!prev || rank[t] > rank[prev]) tier.set(p.author, t);
  }
  let firstTime = 0, returning = 0, core = 0;
  for (const t of tier.values()) {
    if (t === 'first') firstTime++;
    else if (t === 'returning') returning++;
    else core++;
  }
  const outsiders = firstTime + returning;
  return {
    firstTime,
    returning,
    core,
    total: tier.size,
    returningSharePct: outsiders ? Math.round((returning / outsiders) * 100) : null,
  };
}
