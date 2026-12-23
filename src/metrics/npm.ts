export interface NpmDay {
  day: string;
  downloads: number;
}

export interface NpmWeek {
  weekStart: string;
  downloads: number;
}

/** Sum daily downloads into 7-day buckets ending at the last day provided (oldest first). Partial leading days dropped. */
export function weeklyBuckets(days: NpmDay[]): NpmWeek[] {
  const sorted = [...days].sort((a, b) => a.day.localeCompare(b.day));
  const full = Math.floor(sorted.length / 7) * 7;
  const usable = sorted.slice(sorted.length - full);
  const weeks: NpmWeek[] = [];
  for (let i = 0; i < usable.length; i += 7) {
    const chunk = usable.slice(i, i + 7);
    weeks.push({ weekStart: (chunk[0] as NpmDay).day, downloads: chunk.reduce((s, d) => s + d.downloads, 0) });
  }
  return weeks;
}
