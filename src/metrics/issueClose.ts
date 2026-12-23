import type { IssueLite } from '../types.js';
import { hoursBetween, isBot, median, round } from '../util.js';

export interface IssueCloseMetric {
  opened: number;
  closed: number;
  stillOpen: number;
  closeRatePct: number | null;
  medianHoursToClose: number | null;
}

/** Of the issues opened on/after `windowStart` (bots excluded), how many are closed now. */
export function computeIssueClose(issues: IssueLite[], windowStart: Date): IssueCloseMetric {
  const inWindow = issues.filter((i) => new Date(i.createdAt) >= windowStart && !isBot(i.author, i.authorType));
  const closed = inWindow.filter((i) => i.closedAt);
  const med = median(closed.map((i) => hoursBetween(i.createdAt, i.closedAt as string)));
  return {
    opened: inWindow.length,
    closed: closed.length,
    stillOpen: inWindow.length - closed.length,
    closeRatePct: inWindow.length ? round((closed.length / inWindow.length) * 100, 0) : null,
    medianHoursToClose: med === null ? null : round(med, 1),
  };
}
