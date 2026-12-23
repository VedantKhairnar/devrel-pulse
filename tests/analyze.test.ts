import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeRepo } from '../src/analyze.js';
import { GitHubClient, GitHubError } from '../src/github.js';
import { evaluate } from '../src/evaluate.js';
import { statusFor } from '../src/playbook/thresholds.js';
import { fetchHn } from '../src/sources.js';
import { makeMockFetch, NOW } from './helpers.js';

const base = { owner: 'acme', repo: 'widget', now: NOW };

test('analyzeRepo end to end on the mock repo', async () => {
  const log: string[] = [];
  const r = await analyzeRepo({ ...base, fetchFn: makeMockFetch({ log }), npmPackage: 'widget' });
  assert.equal(r.repo.fullName, 'acme/widget');
  assert.equal(r.repo.stars, 450);
  assert.deepEqual(r.warnings, []);

  const by = Object.fromEntries(r.results.map((m) => [m.key, m]));
  // issues: 5 opened in window, 2 closed
  assert.equal(by.issue_close_rate?.value, 40);
  assert.equal(by.issue_close_rate?.status, 'watch');
  // issue first response: median 39h is fine, but only 50% were answered, which downgrades to watch
  assert.equal(by.issue_first_response?.value, 39);
  assert.equal(by.issue_first_response?.status, 'watch');
  // PRs
  assert.equal(by.pr_merge_time?.value, 48);
  assert.equal(by.pr_merge_time?.status, 'good');
  assert.equal(by.pr_first_response?.value, 10);
  assert.equal(by.pr_first_response?.status, 'watch'); // 60% responded
  // carol (GitHub first-time label) and dave (no commits before the window) are new; bob had prior commits
  assert.equal(by.new_contributors?.value, 2);
  assert.equal(by.new_contributors?.status, 'watch');
  assert.deepEqual(
    { first: r.metrics.funnel?.firstTime, returning: r.metrics.funnel?.returning, core: r.metrics.funnel?.core, unchecked: r.metrics.funnel?.unchecked },
    { first: 2, returning: 1, core: 1, unchecked: 0 },
  );
  assert.ok(log.some((l) => l.startsWith('/repos/acme/widget/commits?author=bob')));
  assert.equal(by.release_cadence?.value, 19);
  assert.equal(by.release_cadence?.status, 'good');
  assert.equal(by.bus_factor?.value, 1);
  assert.equal(by.bus_factor?.status, 'problem');
  assert.ok(by.star_growth?.value !== null && (by.star_growth?.value as number) > 0);

  // playbook mapping: problem first, then watch, only for weak metrics
  assert.equal(r.recommendedPlays[0]?.id, 'bus_factor');
  assert.ok(r.recommendedPlays.every((p) => ['problem', 'watch'].includes(by[p.id]?.status as string)));
  assert.ok(!r.recommendedPlays.some((p) => p.id === 'release_cadence'));

  // Hacker News: lookalike repo filtered out, tiny post kept in list but not on the timeline
  assert.equal(r.hn?.submissions.length, 2);
  assert.ok(r.hn?.submissions.every((h) => !h.url.includes('widget-extra')));
  assert.equal(r.hn?.mentionCount, 7);
  assert.equal(r.timeline.hn.length, 1);
  assert.equal(r.timeline.hn[0]?.points, 120);

  // npm
  assert.equal(r.npm?.lastWeek, 1234);
  assert.equal(r.npm?.weekly.length, 52);

  // stars: sampled, so limits must say so
  assert.ok(r.limits.some((l) => /stargazer pages/.test(l)));
  assert.ok(r.timeline.stars.length > 3);
  // requests are bounded
  assert.ok(r.githubRequests < 60, `used ${r.githubRequests} requests`);
  // the stargazer calls use the star+json media type implicitly (mock returns starred_at)
  assert.ok(log.some((l) => l.startsWith('/repos/acme/widget/stargazers')));
});

test('analyzeRepo: rate limit mid-run degrades gracefully with a clear warning', async () => {
  const r = await analyzeRepo({ ...base, fetchFn: makeMockFetch({ rateLimitAfter: 2 }), hn: false });
  assert.equal(r.repo.fullName, 'acme/widget');
  assert.ok(r.warnings.some((w) => /rate limit/i.test(w) && /GITHUB_TOKEN/.test(w)));
  assert.ok(r.warnings.some((w) => /skipped/.test(w)));
  const unknown = r.results.filter((m) => m.status === 'unknown');
  assert.ok(unknown.length >= 5);
  assert.ok(r.metrics.prMerge === null || r.results.length === 8);
});

test('analyzeRepo: rate limit on the very first call throws a readable error', async () => {
  await assert.rejects(
    analyzeRepo({ ...base, fetchFn: makeMockFetch({ rateLimitAfter: 0 }) }),
    (e: unknown) => e instanceof GitHubError && e.kind === 'rate_limit' && /GITHUB_TOKEN/.test(e.message) && /resets at/.test(e.message),
  );
});

test('analyzeRepo: unknown repo gives a not-found error', async () => {
  await assert.rejects(
    analyzeRepo({ ...base, repo: 'missing', fetchFn: makeMockFetch() }),
    (e: unknown) => e instanceof GitHubError && e.kind === 'not_found',
  );
});

test('GitHubClient sends token and star media type', async () => {
  const seen: { url: string; headers: Record<string, string> }[] = [];
  const fetchFn = (async (url: string, init?: RequestInit) => {
    seen.push({ url, headers: init?.headers as Record<string, string> });
    return new Response('[]', { status: 200 });
  }) as unknown as typeof fetch;
  const gh = new GitHubClient({ token: 'tok', fetchFn });
  await gh.get('/repos/a/b/stargazers', { per_page: 100, page: 2 }, 'application/vnd.github.star+json');
  assert.equal(seen[0]?.headers.Authorization, 'Bearer tok');
  assert.equal(seen[0]?.headers.Accept, 'application/vnd.github.star+json');
  assert.match(seen[0]?.url ?? '', /per_page=100&page=2/);
});

test('thresholds: lower-is-better and higher-is-better', () => {
  assert.equal(statusFor('issue_first_response', 24), 'good');
  assert.equal(statusFor('issue_first_response', 100), 'watch');
  assert.equal(statusFor('issue_first_response', 400), 'problem');
  assert.equal(statusFor('bus_factor', 5), 'good');
  assert.equal(statusFor('bus_factor', 3), 'watch');
  assert.equal(statusFor('bus_factor', 1), 'problem');
  assert.equal(statusFor('bus_factor', 1, { bus_factor: { direction: 'higher', good: 1, watch: 1, unit: 'people' } }), 'good');
});

test('evaluate: missing data is "unknown", never invented', () => {
  const res = evaluate({ issueResponse: null, prResponse: null, prMerge: null, issueClose: null, funnel: null, releases: null, busFactor: null, stars: null });
  assert.equal(res.length, 8);
  assert.ok(res.every((m) => m.status === 'unknown' && m.value === null));
});

test('fetchHn requires an exact repo match', async () => {
  const hn = await fetchHn('acme', 'widget', makeMockFetch());
  assert.deepEqual(hn.submissions.map((h) => h.id).sort(), ['111', '333']);
});

test('analyzeRepo: stargazers 404 gives a clear warning and no invented star numbers', async () => {
  const r = await analyzeRepo({ ...base, fetchFn: makeMockFetch({ noStargazers: true }), hn: false });
  const stars = r.results.find((m) => m.key === 'star_growth');
  assert.equal(stars?.status, 'unknown');
  assert.equal(stars?.value, null);
  assert.ok(r.warnings.some((w) => /Star history unavailable/.test(w)));
  assert.equal(r.timeline.stars.length, 0);
  // everything else still works
  assert.equal(r.results.find((m) => m.key === 'bus_factor')?.status, 'problem');
});

test('analyzeRepo: repos with issues disabled say so instead of showing 0', async () => {
  const r = await analyzeRepo({ ...base, fetchFn: makeMockFetch({ issuesDisabled: true }), hn: false });
  assert.equal(r.repo.hasIssues, false);
  const close = r.results.find((m) => m.key === 'issue_close_rate');
  const resp = r.results.find((m) => m.key === 'issue_first_response');
  assert.equal(close?.status, 'unknown');
  assert.match(close?.detail ?? '', /disabled/);
  assert.match(resp?.detail ?? '', /disabled/);
  assert.ok(r.limits.some((l) => /disabled/.test(l)));
  assert.deepEqual(r.warnings, []);
});
