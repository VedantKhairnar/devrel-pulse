import type { HnHit } from './types.js';
import type { NpmDay } from './metrics/npm.js';

interface AlgoliaHit {
  objectID: string;
  title?: string | null;
  story_title?: string | null;
  url?: string | null;
  points?: number | null;
  num_comments?: number | null;
  created_at: string;
  _tags?: string[];
}

export interface HnResult {
  /** Stories submitted with a link to the repo. */
  submissions: HnHit[];
  /** Number of stories/comments that mention "owner/repo" in text (not necessarily links). */
  mentionCount: number;
}

async function getJson<T>(fetchFn: typeof fetch, url: string): Promise<T> {
  let res: Response;
  try {
    res = await fetchFn(url, { headers: { 'User-Agent': 'devrel-pulse', Accept: 'application/json' } });
  } catch (e) {
    throw new Error(`network error for ${new URL(url).host}: ${(e as Error).message}`);
  }
  if (!res.ok) throw new Error(`${new URL(url).host} returned HTTP ${res.status}`);
  return (await res.json()) as T;
}

/** Hacker News via the public Algolia API: link submissions to the repo plus a text-mention count. */
export async function fetchHn(owner: string, repo: string, fetchFn: typeof fetch = fetch): Promise<HnResult> {
  const slug = `${owner}/${repo}`;
  const byUrl = new URL('https://hn.algolia.com/api/v1/search');
  byUrl.searchParams.set('query', `github.com/${slug}`);
  byUrl.searchParams.set('restrictSearchableAttributes', 'url');
  byUrl.searchParams.set('tags', 'story');
  byUrl.searchParams.set('hitsPerPage', '50');
  const r1 = await getJson<{ hits: AlgoliaHit[] }>(fetchFn, byUrl.toString());
  const submissions = r1.hits
    .filter((h) => new RegExp(`github\\.com/${escapeRe(slug)}(?:\\.git)?(?:[/?#]|$)`, 'i').test(h.url ?? ''))
    .map<HnHit>((h) => ({
      id: h.objectID,
      title: h.title ?? h.story_title ?? '(untitled)',
      url: h.url ?? '',
      hnUrl: `https://news.ycombinator.com/item?id=${h.objectID}`,
      points: h.points ?? 0,
      comments: h.num_comments ?? 0,
      date: h.created_at,
    }))
    .sort((a, b) => b.points - a.points);

  let mentionCount = 0;
  try {
    const m = new URL('https://hn.algolia.com/api/v1/search');
    m.searchParams.set('query', `"${slug}"`);
    m.searchParams.set('tags', '(story,comment)');
    m.searchParams.set('hitsPerPage', '1');
    const r2 = await getJson<{ nbHits?: number }>(fetchFn, m.toString());
    mentionCount = r2.nbHits ?? 0;
  } catch {
    mentionCount = 0;
  }
  return { submissions, mentionCount };
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export interface NpmResult {
  package: string;
  lastWeek: number;
  lastMonth: number;
  days: NpmDay[];
}

/** npm download counts (public API, no key). */
export async function fetchNpm(pkg: string, fetchFn: typeof fetch = fetch): Promise<NpmResult> {
  const enc = pkg.startsWith('@') ? `@${encodeURIComponent(pkg.slice(1)).replace('%2F', '/')}` : encodeURIComponent(pkg);
  const base = 'https://api.npmjs.org/downloads';
  const [week, month, range] = await Promise.all([
    getJson<{ downloads: number }>(fetchFn, `${base}/point/last-week/${enc}`),
    getJson<{ downloads: number }>(fetchFn, `${base}/point/last-month/${enc}`),
    getJson<{ downloads: NpmDay[] }>(fetchFn, `${base}/range/last-year/${enc}`),
  ]);
  return { package: pkg, lastWeek: week.downloads, lastMonth: month.downloads, days: range.downloads ?? [] };
}
