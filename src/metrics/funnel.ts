import type { PullLite } from '../types.js';
import { isBot } from '../util.js';

export interface FunnelMetric {
  /** People who opened a PR in the window. */
  firstTime: number;
  returning: number;
  core: number;
  total: number;
  /** Outside contributors whose history was not checked (lookup cap reached); not counted as returning. */
  unchecked: number;
  /** returning / (firstTime + returning): are outside contributors coming back? null if no outsiders. */
  returningSharePct: number | null;
}

const CORE = new Set(['OWNER', 'MEMBER', 'COLLABORATOR']);
const FIRST = new Set(['FIRST_TIME_CONTRIBUTOR', 'FIRST_TIMER']);

/**
 * Contributor funnel from PR authors in the window. Each person is counted once, in their highest tier
 * seen in the window (core > returning > first-time). Bots excluded.
 *
 * - core: GitHub marks the author OWNER, MEMBER or COLLABORATOR. Members whose org membership is private
 *   show up as CONTRIBUTOR, so they are counted as returning contributors, not core.
 * - first-time: GitHub's first-time labels, or (when `priorCommits` is given) an author with no commits
 *   before the window. GitHub reads the label at fetch time, so a first PR that has since been merged no
 *   longer carries it; the commit lookup fixes that.
 * - returning: an outside contributor with commits before the window.
 *
 * `priorCommits[login]` is true/false when checked. With it, unchecked outside authors go to `unchecked`
 * instead of being guessed. Without it (offline use, tests), labels alone decide.
 */
export function computeFunnel(prs: PullLite[], windowStart: Date, priorCommits?: Record<string, boolean>): FunnelMetric {
  const tier = new Map<string, 'core' | 'returning' | 'first' | 'unchecked'>();
  const rank = { unchecked: 0, first: 1, returning: 2, core: 3 } as const;
  for (const p of prs) {
    if (new Date(p.createdAt) < windowStart || isBot(p.author, p.authorType)) continue;
    let t: 'core' | 'returning' | 'first' | 'unchecked';
    if (CORE.has(p.association)) t = 'core';
    else if (FIRST.has(p.association)) t = 'first';
    else if (!priorCommits) t = 'returning';
    else if (priorCommits[p.author] === true) t = 'returning';
    else if (priorCommits[p.author] === false) t = 'first';
    else t = 'unchecked';
    const prev = tier.get(p.author);
    if (!prev || rank[t] > rank[prev]) tier.set(p.author, t);
  }
  let firstTime = 0, returning = 0, core = 0, unchecked = 0;
  for (const t of tier.values()) {
    if (t === 'first') firstTime++;
    else if (t === 'returning') returning++;
    else if (t === 'unchecked') unchecked++;
    else core++;
  }
  const outsiders = firstTime + returning;
  return {
    firstTime,
    returning,
    core,
    total: tier.size,
    unchecked,
    returningSharePct: outsiders ? Math.round((returning / outsiders) * 100) : null,
  };
}
