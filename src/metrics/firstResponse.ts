import type { ResponseItem } from '../types.js';
import { hoursBetween, isBot, median, round } from '../util.js';

export interface FirstResponseMetric {
  sampleSize: number;
  responded: number;
  unanswered: number;
  respondedPct: number | null;
  medianHours: number | null;
  within48hPct: number | null;
}

/**
 * Time to first response by someone other than the author (humans only).
 * Items younger than `graceHours` without a reply are left out: they have not had a fair chance yet.
 */
export function computeFirstResponse(items: ResponseItem[], now: Date, graceHours = 48): FirstResponseMetric {
  const judged = items.filter((it) => {
    if (isBot(it.author, it.authorType)) return false;
    const answered = firstReply(it) !== null;
    return answered || hoursBetween(it.createdAt, now) >= graceHours;
  });
  const hours: number[] = [];
  for (const it of judged) {
    const reply = firstReply(it);
    if (reply) hours.push(Math.max(0, hoursBetween(it.createdAt, reply)));
  }
  const sampleSize = judged.length;
  const responded = hours.length;
  return {
    sampleSize,
    responded,
    unanswered: sampleSize - responded,
    respondedPct: sampleSize ? round((responded / sampleSize) * 100, 0) : null,
    medianHours: median(hours) === null ? null : round(median(hours) as number, 1),
    within48hPct: sampleSize ? round((hours.filter((h) => h <= 48).length / sampleSize) * 100, 0) : null,
  };
}

function firstReply(it: ResponseItem): string | null {
  const times = it.events
    .filter((e) => e.author !== it.author && !isBot(e.author, e.authorType))
    .map((e) => e.at)
    .sort();
  return times[0] ?? null;
}
