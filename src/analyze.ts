import { GitHubClient, GitHubError, parseLastPage } from './github.js';
import { fetchHn, fetchNpm, type HnResult } from './sources.js';
import type {
  ContributorLite, HnHit, IssueLite, MetricResult, PullLite, ReleaseLite, RepoInfo, ResponseItem, StarPoint, StarSample,
} from './types.js';
import { computeFirstResponse } from './metrics/firstResponse.js';
import { computePrMerge } from './metrics/prMerge.js';
import { computeIssueClose } from './metrics/issueClose.js';
import { computeFunnel } from './metrics/funnel.js';
import { computeReleaseCadence } from './metrics/releases.js';
import { computeBusFactor } from './metrics/busFactor.js';
import { buildStarCurve, computeStarGrowth, samplePages } from './metrics/stars.js';
import { weeklyBuckets, type NpmWeek } from './metrics/npm.js';
import { evaluate, type Metrics } from './evaluate.js';
import { plays, type Play } from './playbook/index.js';
import type { Threshold } from './playbook/thresholds.js';
import type { MetricKey } from './types.js';
import { DAY, isBot, mapLimit, spread } from './util.js';

export interface AnalyzeOptions {
  owner: string;
  repo: string;
  token?: string;
  fetchFn?: typeof fetch;
  now?: Date;
  windowDays?: number;
  /** Items per kind (issues, PRs) whose comments are read for first-response time. */
  sample?: number;
  /** Max stargazer pages to sample for the star curve. */
  starPages?: number;
  npmPackage?: string;
  hn?: boolean;
  thresholds?: Partial<Record<MetricKey, Threshold>>;
}

export interface Report {
  schemaVersion: 1;
  tool: 'devrel-pulse';
  generatedAt: string;
  windowDays: number;
  repo: RepoInfo;
  metrics: Metrics;
  results: MetricResult[];
  /** Plays for metrics rated watch or problem, worst first. */
  recommendedPlays: Play[];
  timeline: { stars: StarPoint[]; hn: HnHit[] };
  hn: HnResult | null;
  npm: { package: string; lastWeek: number; lastMonth: number; weekly: NpmWeek[] } | null;
  /** Honest description of what was sampled or capped. */
  limits: string[];
  /** Things that failed (rate limit, missing data). */
  warnings: string[];
  githubRequests: number;
  authenticated: boolean;
}

interface RawPull {
  number: number;
  user: { login: string; type?: string } | null;
  author_association: string;
  created_at: string;
  closed_at: string | null;
  merged_at: string | null;
}
interface RawIssue {
  number: number;
  user: { login: string; type?: string } | null;
  created_at: string;
  closed_at: string | null;
  comments: number;
  pull_request?: unknown;
}
interface RawComment {
  created_at?: string;
  submitted_at?: string | null;
  user: { login: string; type?: string } | null;
}

export async function analyzeRepo(opts: AnalyzeOptions): Promise<Report> {
  const now = opts.now ?? new Date();
  const windowDays = opts.windowDays ?? 90;
  const windowStart = new Date(now.getTime() - windowDays * DAY);
  const fetchFn = opts.fetchFn ?? fetch;
  const gh = new GitHubClient({ token: opts.token, fetchFn });
  const sample = opts.sample ?? (opts.token ? 25 : 8);
  const starPages = opts.starPages ?? (opts.token ? 12 : 6);
  /** Pages of 100 read when walking PRs/issues back to the window start. */
  const maxListPages = opts.token ? 25 : 3;
  /** Authors whose earlier commits are looked up to separate first-time from returning contributors. */
  const maxAuthorLookups = opts.token ? 120 : 6;
  const { owner, repo } = opts;
  const base = `/repos/${owner}/${repo}`;
  const warnings: string[] = [];
  const limits: string[] = [];
  let rateLimited = false;
  let pullsTruncated = false;
  let issuesTruncated = false;

  /** Run a collection step; on failure record a warning and return null. Stop early once rate limited. */
  async function step<T>(name: string, fn: () => Promise<T>): Promise<T | null> {
    if (rateLimited) {
      warnings.push(`${name}: skipped because the GitHub rate limit was reached earlier.`);
      return null;
    }
    try {
      return await fn();
    } catch (e) {
      if (e instanceof GitHubError && e.kind === 'rate_limit') {
        rateLimited = true;
        warnings.push(`${name}: ${e.message}`);
      } else {
        warnings.push(`${name}: ${(e as Error).message}`);
      }
      return null;
    }
  }

  // 1. Repo metadata (required: errors propagate with a clear message).
  const { data: r } = await gh.get<{
    full_name: string; description: string | null; html_url: string; stargazers_count: number; forks_count: number;
    open_issues_count: number; created_at: string; pushed_at: string | null; language: string | null;
    license: { spdx_id: string } | null; archived: boolean; has_issues?: boolean;
  }>(base);
  const info: RepoInfo = {
    owner, repo, fullName: r.full_name, description: r.description, url: r.html_url, stars: r.stargazers_count,
    forks: r.forks_count, openIssues: r.open_issues_count, createdAt: r.created_at, pushedAt: r.pushed_at,
    language: r.language, license: r.license?.spdx_id ?? null, archived: r.archived, hasIssues: r.has_issues !== false,
  };

  // 2. Pull requests (newest first, stop when older than the window).
  const pulls: PullLite[] | null = await step('Pull requests', async () => {
    const { items, truncated } = await gh.paginate<RawPull>(`${base}/pulls`, { state: 'all', sort: 'created', direction: 'desc', per_page: 100 }, maxListPages,
      (page) => new Date((page[page.length - 1] as RawPull).created_at) < windowStart);
    const lite = items.map<PullLite>((p) => ({
      number: p.number, author: p.user?.login ?? 'ghost', authorType: p.user?.type, association: p.author_association,
      createdAt: p.created_at, closedAt: p.closed_at, mergedAt: p.merged_at,
    }));
    pullsTruncated = truncated;
    if (truncated) limits.push(`Pull requests: only the newest ${items.length} were read (page cap ${maxListPages}), so PR metrics cover ${windowLabel(lite, windowStart, now)}.`);
    return lite;
  });

  // 3. Issues.
  if (!info.hasIssues) limits.push('Issues are disabled on this repository, so issue metrics do not apply.');
  const rawIssues = !info.hasIssues ? null : await step('Issues', async () => {
    const { items, truncated } = await gh.paginate<RawIssue>(`${base}/issues`, { state: 'all', sort: 'created', direction: 'desc', per_page: 100 }, maxListPages,
      (page) => new Date((page[page.length - 1] as RawIssue).created_at) < windowStart);
    const onlyIssues = items.filter((i) => !i.pull_request);
    issuesTruncated = truncated;
    if (truncated) limits.push(`Issues: only the newest ${items.length} items (issues and PRs) were read, so issue metrics cover ${windowLabel(onlyIssues.map((i) => ({ createdAt: i.created_at })), windowStart, now)}.`);
    return onlyIssues;
  });
  const issues: IssueLite[] | null = rawIssues
    ? rawIssues.map((i) => ({ number: i.number, author: i.user?.login ?? 'ghost', authorType: i.user?.type, createdAt: i.created_at, closedAt: i.closed_at }))
    : null;

  // 4. Contributors (all-time commit counts).
  const contributors = await step('Contributors', async () => {
    const { items, truncated } = await gh.paginate<{ login: string; contributions: number; type?: string }>(`${base}/contributors`, { per_page: 100 }, 2);
    if (truncated) limits.push('Bus factor: only the top 200 contributors by commits were read; the share of 50% is computed over those commits.');
    return items.map<ContributorLite>((c) => ({ login: c.login, contributions: c.contributions, type: c.type }));
  });

  // 5. Releases.
  const releases = await step('Releases', async () => {
    const { items } = await gh.paginate<{ tag_name: string; published_at: string | null; prerelease: boolean; draft: boolean }>(`${base}/releases`, { per_page: 100 }, 2);
    return items.filter((x) => x.published_at).map<ReleaseLite>((x) => ({ tag: x.tag_name, publishedAt: x.published_at as string, prerelease: x.prerelease, draft: x.draft }));
  });

  // 6. Star curve from sampled stargazer pages.
  const starCurve = await step('Stars', async () => {
    if (info.stars === 0) return [];
    try {
      return await sampleStars();
    } catch (e) {
      if (e instanceof GitHubError && e.kind === 'not_found') {
        throw new Error('Star history unavailable: GitHub returned 404 for this repository\'s stargazers list, so star growth cannot be estimated.');
      }
      throw e;
    }
  });

  async function sampleStars(): Promise<StarPoint[]> {
    const lastPage = Math.max(1, Math.ceil(info.stars / 100));
    const pages = samplePages(lastPage, starPages);
    const samples: StarSample[] = [];
    await mapLimit(pages, 4, async (page) => {
      const { data } = await gh.get<{ starred_at: string }[]>(`${base}/stargazers`, { per_page: 100, page }, 'application/vnd.github.star+json');
      if (data.length === 0) return;
      samples.push({ index: (page - 1) * 100 + 1, starredAt: (data[0] as { starred_at: string }).starred_at });
      samples.push({ index: (page - 1) * 100 + data.length, starredAt: (data[data.length - 1] as { starred_at: string }).starred_at });
    });
    limits.push(`Stars: the curve is built from ${pages.length} of ${lastPage} stargazer pages (first and last star of each page); gains between sample points are interpolated, so short spikes are smoothed out.`);
    return buildStarCurve(samples, info.stars, now, info.createdAt);
  }

  // 7. First-response samples (comments are fetched per item: this is the expensive part).
  const issueResponse = rawIssues && issues
    ? await step('Issue responses', async () => {
        const cand = rawIssues.filter((i) => new Date(i.created_at) >= windowStart && !isBot(i.user?.login, i.user?.type));
        const picked = spread(cand, sample);
        if (cand.length > picked.length) limits.push(`Issue first response: sampled ${picked.length} of ${cand.length} issues opened in the window, spread evenly.`);
        const items = await mapLimit(picked, 5, async (i) => {
          const events = i.comments > 0
            ? (await gh.get<RawComment[]>(`${base}/issues/${i.number}/comments`, { per_page: 10 })).data.map(toEvent)
            : [];
          return { number: i.number, author: i.user?.login ?? 'ghost', authorType: i.user?.type, createdAt: i.created_at, events } satisfies ResponseItem;
        });
        return computeFirstResponse(items, now);
      })
    : null;

  const prResponse = pulls
    ? await step('PR responses', async () => {
        const cand = (pulls as PullLite[]).filter((p) => new Date(p.createdAt) >= windowStart && !isBot(p.author, p.authorType));
        const picked = spread(cand, sample);
        if (cand.length > picked.length) limits.push(`PR first response: sampled ${picked.length} of ${cand.length} PRs opened in the window, spread evenly. Reviews and comments both count.`);
        const items = await mapLimit(picked, 5, async (p) => {
          const [comments, reviews] = await Promise.all([
            gh.get<RawComment[]>(`${base}/issues/${p.number}/comments`, { per_page: 10 }),
            gh.get<RawComment[]>(`${base}/pulls/${p.number}/reviews`, { per_page: 10 }),
          ]);
          return { number: p.number, author: p.author, authorType: p.authorType, createdAt: p.createdAt, events: [...comments.data, ...reviews.data].map(toEvent) } satisfies ResponseItem;
        });
        return computeFirstResponse(items, now);
      })
    : null;

  // 8. Optional public sources.
  let hn: HnResult | null = null;
  if (opts.hn !== false) {
    try {
      hn = await fetchHn(owner, repo, fetchFn);
    } catch (e) {
      warnings.push(`Hacker News: ${(e as Error).message}`);
    }
  }
  let npm: Report['npm'] = null;
  if (opts.npmPackage) {
    try {
      const n = await fetchNpm(opts.npmPackage, fetchFn);
      npm = { package: n.package, lastWeek: n.lastWeek, lastMonth: n.lastMonth, weekly: weeklyBuckets(n.days) };
    } catch (e) {
      warnings.push(`npm (${opts.npmPackage}): ${(e as Error).message}`);
    }
  }

  // 9. Metrics.
  const prStart = effectiveStart(pulls, windowStart, pullsTruncated);
  const issueStart = effectiveStart(issues, windowStart, issuesTruncated);

  // Contributor history: who had commits before the window (separates first-time from returning).
  const priorCommits = pulls
    ? await step('Contributor history', async () => {
        const need = [...new Set(
          pulls
            .filter((p) => new Date(p.createdAt) >= prStart && !isBot(p.author, p.authorType) && !['OWNER', 'MEMBER', 'COLLABORATOR', 'FIRST_TIME_CONTRIBUTOR', 'FIRST_TIMER'].includes(p.association))
            .map((p) => p.author),
        )];
        const list = need.slice(0, maxAuthorLookups);
        if (need.length > list.length) limits.push(`Contributor funnel: checked prior commits for ${list.length} of ${need.length} outside PR authors; the rest are reported as "unchecked".`);
        const out: Record<string, boolean> = {};
        await mapLimit(list, 5, async (login) => {
          const { data } = await gh.get<unknown[]>(`${base}/commits`, { author: login, until: prStart.toISOString(), per_page: 1 });
          out[login] = data.length > 0;
        });
        return out;
      })
    : null;

  const metrics: Metrics = {
    issueResponse,
    prResponse,
    prMerge: pulls ? computePrMerge(pulls, prStart) : null,
    issueClose: issues ? computeIssueClose(issues, issueStart) : null,
    funnel: pulls ? computeFunnel(pulls, prStart, priorCommits ?? {}) : null,
    releases: releases ? computeReleaseCadence(releases, now) : null,
    busFactor: contributors ? computeBusFactor(contributors) : null,
    stars: starCurve && starCurve.length > 1 ? computeStarGrowth(starCurve, info.stars, now) : null,
  };
  const results = evaluate(metrics, opts.thresholds, {
    prDays: Math.max(1, Math.round((now.getTime() - prStart.getTime()) / DAY)),
    issueDays: Math.max(1, Math.round((now.getTime() - issueStart.getTime()) / DAY)),
    issuesDisabled: !info.hasIssues,
  });
  const rank = { problem: 0, watch: 1, good: 2, unknown: 3 } as const;
  const recommendedPlays = results
    .filter((x) => x.status === 'problem' || x.status === 'watch')
    .sort((a, b) => rank[a.status as 'problem' | 'watch'] - rank[b.status as 'problem' | 'watch'])
    .map((x) => plays[x.playId]);

  const hnTimeline = (hn?.submissions ?? []).filter((h) => h.points >= 5);
  return {
    schemaVersion: 1,
    tool: 'devrel-pulse',
    generatedAt: now.toISOString(),
    windowDays,
    repo: info,
    metrics,
    results,
    recommendedPlays,
    timeline: { stars: starCurve ?? [], hn: hnTimeline },
    hn,
    npm,
    limits: [...new Set(limits)],
    warnings,
    githubRequests: gh.requests,
    authenticated: Boolean(opts.token),
  };
}

function toEvent(c: RawComment) {
  return { at: (c.created_at ?? c.submitted_at ?? '') as string, author: c.user?.login ?? 'ghost', authorType: c.user?.type };
}

function windowLabel(items: { createdAt: string }[], windowStart: Date, now: Date): string {
  const oldest = items.reduce<string | null>((o, i) => (o === null || i.createdAt < o ? i.createdAt : o), null);
  if (!oldest || new Date(oldest) <= windowStart) return `the last ${Math.round((now.getTime() - windowStart.getTime()) / DAY)} days`;
  return `since ${oldest.slice(0, 10)} (shorter than the window)`;
}

/** If paging was cut off before reaching the window start, only trust data back to the oldest item fetched. */
function effectiveStart(items: { createdAt: string }[] | null, windowStart: Date, truncated: boolean): Date {
  if (!truncated || !items || items.length === 0) return windowStart;
  const oldest = items.reduce((o, i) => (i.createdAt < o ? i.createdAt : o), items[0]!.createdAt);
  return new Date(oldest) > windowStart ? new Date(oldest) : windowStart;
}
