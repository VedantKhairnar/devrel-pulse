import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeFirstResponse } from '../src/metrics/firstResponse.js';
import { computePrMerge } from '../src/metrics/prMerge.js';
import { computeIssueClose } from '../src/metrics/issueClose.js';
import { computeFunnel } from '../src/metrics/funnel.js';
import { computeReleaseCadence } from '../src/metrics/releases.js';
import { computeBusFactor } from '../src/metrics/busFactor.js';
import { buildStarCurve, computeStarGrowth, samplePages, starsAt } from '../src/metrics/stars.js';
import { weeklyBuckets } from '../src/metrics/npm.js';
import { median, spread } from '../src/util.js';
import { parseRepoRef } from '../src/repoRef.js';

const now = new Date('2026-03-01T00:00:00Z');
const start = new Date('2025-12-01T00:00:00Z');

test('median handles odd, even and empty', () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([1, 2, 3, 4]), 2.5);
  assert.equal(median([]), null);
});

test('spread keeps first and last and caps the size', () => {
  const out = spread([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 4);
  assert.equal(out.length, 4);
  assert.equal(out[0], 1);
  assert.equal(out[out.length - 1], 10);
  assert.deepEqual(spread([1, 2], 5), [1, 2]);
});

test('firstResponse: ignores author and bot replies, grace period, median', () => {
  const items = [
    { number: 1, author: 'a', createdAt: '2026-02-24T00:00:00Z', events: [{ at: '2026-02-24T06:00:00Z', author: 'm' }] },
    { number: 2, author: 'b', createdAt: '2026-02-15T00:00:00Z', events: [{ at: '2026-02-18T00:00:00Z', author: 'm' }] },
    { number: 3, author: 'c', createdAt: '2026-01-05T00:00:00Z', events: [] },
    { number: 4, author: 'd', createdAt: '2026-01-02T00:00:00Z', events: [{ at: '2026-01-02T01:00:00Z', author: 'd' }, { at: '2026-01-02T02:00:00Z', author: 'ci[bot]', authorType: 'Bot' }] },
    { number: 5, author: 'e', createdAt: '2026-02-28T20:00:00Z', events: [] }, // 4h old, unanswered: not judged yet
    { number: 6, author: 'renovate[bot]', authorType: 'Bot', createdAt: '2026-02-01T00:00:00Z', events: [] },
  ];
  const m = computeFirstResponse(items, now);
  assert.equal(m.sampleSize, 4);
  assert.equal(m.responded, 2);
  assert.equal(m.unanswered, 2);
  assert.equal(m.medianHours, 39);
  assert.equal(m.respondedPct, 50);
  assert.equal(m.within48hPct, 25);
});

test('firstResponse: empty input gives nulls', () => {
  const m = computeFirstResponse([], now);
  assert.equal(m.sampleSize, 0);
  assert.equal(m.medianHours, null);
  assert.equal(m.respondedPct, null);
});

const pr = (n: number, author: string, assoc: string, created: string, closed: string | null, merged: string | null, authorType?: string) => ({
  number: n, author, authorType, association: assoc, createdAt: created, closedAt: closed, mergedAt: merged,
});
const prs = [
  pr(101, 'alice', 'OWNER', '2026-02-20T00:00:00Z', '2026-02-21T00:00:00Z', '2026-02-21T00:00:00Z'),
  pr(102, 'bob', 'FIRST_TIME_CONTRIBUTOR', '2026-02-10T00:00:00Z', '2026-02-17T00:00:00Z', '2026-02-17T00:00:00Z'),
  pr(103, 'bob', 'CONTRIBUTOR', '2026-01-10T00:00:00Z', '2026-01-12T00:00:00Z', '2026-01-12T00:00:00Z'),
  pr(104, 'carol', 'FIRST_TIME_CONTRIBUTOR', '2026-01-20T00:00:00Z', '2026-01-25T00:00:00Z', null),
  pr(105, 'dependabot[bot]', 'NONE', '2026-02-01T00:00:00Z', '2026-02-02T00:00:00Z', '2026-02-02T00:00:00Z', 'Bot'),
  pr(106, 'dave', 'NONE', '2026-02-25T00:00:00Z', null, null),
  pr(90, 'alice', 'OWNER', '2025-10-01T00:00:00Z', '2025-10-02T00:00:00Z', '2025-10-02T00:00:00Z'),
];

test('prMerge: window, bots, median and merge rate', () => {
  const m = computePrMerge(prs, start);
  assert.equal(m.opened, 5);
  assert.equal(m.merged, 3);
  assert.equal(m.closedUnmerged, 1);
  assert.equal(m.stillOpen, 1);
  assert.equal(m.medianHoursToMerge, 48);
  assert.equal(m.mergeRatePct, 75);
});

test('prMerge: nothing merged gives null median', () => {
  const m = computePrMerge([pr(1, 'x', 'NONE', '2026-02-01T00:00:00Z', null, null)], start);
  assert.equal(m.medianHoursToMerge, null);
  assert.equal(m.mergeRatePct, null);
});

test('issueClose: close rate and median time to close', () => {
  const issues = [
    { number: 1, author: 'a', createdAt: '2026-02-24T00:00:00Z', closedAt: '2026-02-26T00:00:00Z' },
    { number: 2, author: 'b', createdAt: '2026-02-15T00:00:00Z', closedAt: null },
    { number: 3, author: 'c', createdAt: '2026-01-02T00:00:00Z', closedAt: '2026-01-03T00:00:00Z' },
    { number: 4, author: 'bot[bot]', authorType: 'Bot', createdAt: '2026-01-02T00:00:00Z', closedAt: null },
    { number: 5, author: 'old', createdAt: '2025-01-01T00:00:00Z', closedAt: null },
  ];
  const m = computeIssueClose(issues, start);
  assert.equal(m.opened, 3);
  assert.equal(m.closed, 2);
  assert.equal(m.closeRatePct, 67);
  assert.equal(m.medianHoursToClose, 36);
});

test('funnel: highest tier wins, bots excluded, returning share', () => {
  const f = computeFunnel(prs, start);
  assert.deepEqual({ first: f.firstTime, ret: f.returning, core: f.core, total: f.total }, { first: 1, ret: 2, core: 1, total: 4 });
  assert.equal(f.returningSharePct, 67);
});

test('funnel: prior-commit lookup fixes merged first PRs that lost their first-time label', () => {
  const f = computeFunnel(prs, start, { bob: true, dave: false, carol: true });
  // carol keeps her GitHub label (first), bob has history (returning), dave has none (first), alice core
  assert.deepEqual({ first: f.firstTime, ret: f.returning, core: f.core, unchecked: f.unchecked }, { first: 2, ret: 1, core: 1, unchecked: 0 });
  assert.equal(f.returningSharePct, 33);
  // authors that were not looked up are reported as unchecked, not guessed
  const g = computeFunnel(prs, start, {});
  assert.deepEqual({ first: g.firstTime, ret: g.returning, unchecked: g.unchecked }, { first: 1, ret: 0, unchecked: 2 });
});

test('funnel: no outsiders gives null share', () => {
  const f = computeFunnel([pr(1, 'a', 'OWNER', '2026-02-01T00:00:00Z', null, null)], start);
  assert.equal(f.returningSharePct, null);
  assert.equal(f.core, 1);
});

test('releases: skips prereleases and drafts, cadence and recency', () => {
  const r = computeReleaseCadence([
    { tag: 'v1.3.0-rc.1', publishedAt: '2026-02-20T00:00:00Z', prerelease: true, draft: false },
    { tag: 'v1.2.0', publishedAt: '2026-02-10T00:00:00Z', prerelease: false, draft: false },
    { tag: 'v1.1.0', publishedAt: '2026-01-10T00:00:00Z', prerelease: false, draft: false },
    { tag: 'v1.0.0', publishedAt: '2025-12-01T00:00:00Z', prerelease: false, draft: false },
  ], now);
  assert.equal(r.total, 3);
  assert.equal(r.lastTag, 'v1.2.0');
  assert.equal(r.daysSinceLast, 19);
  assert.equal(r.medianIntervalDays, 35.5);
  assert.equal(r.last365d, 3);
});

test('releases: none gives nulls', () => {
  const r = computeReleaseCadence([], now);
  assert.equal(r.daysSinceLast, null);
  assert.equal(r.total, 0);
});

test('busFactor: smallest group reaching 50%, bots excluded', () => {
  const b = computeBusFactor([
    { login: 'a', contributions: 40 }, { login: 'b', contributions: 30 }, { login: 'c', contributions: 20 },
    { login: 'd', contributions: 10 }, { login: 'dependabot[bot]', contributions: 500, type: 'Bot' },
  ]);
  assert.equal(b.busFactor, 2);
  assert.equal(b.totalCommitsConsidered, 100);
  assert.equal(b.topContributors[0]?.login, 'a');
  assert.equal(computeBusFactor([{ login: 'a', contributions: 60 }, { login: 'b', contributions: 40 }]).busFactor, 1);
  assert.equal(computeBusFactor([]).busFactor, null);
});

test('stars: interpolation, growth, page sampling', () => {
  const curve = buildStarCurve(
    [{ index: 1, starredAt: '2025-06-01T00:00:00Z' }, { index: 100, starredAt: '2025-09-01T00:00:00Z' }, { index: 400, starredAt: '2026-01-01T00:00:00Z' }],
    500, now,
  );
  assert.equal(curve[curve.length - 1]?.stars, 500);
  assert.equal(starsAt(curve, new Date('2025-01-01T00:00:00Z')), null);
  assert.equal(Math.round(starsAt(curve, new Date('2025-09-01T00:00:00Z')) as number), 100);
  const g = computeStarGrowth(curve, 500, now);
  assert.ok((g.gain90d as number) > (g.gain30d as number));
  assert.ok((g.growth90dPct as number) > 0);
  assert.equal(g.estimated, true);
  assert.deepEqual(samplePages(3, 12), [1, 2, 3]);
  const pages = samplePages(450, 6);
  assert.equal(pages.length, 6);
  assert.equal(pages[0], 1);
  assert.equal(pages[5], 450);
});

test('npm weeklyBuckets sums whole weeks only', () => {
  const days = Array.from({ length: 16 }, (_, i) => ({ day: `2026-02-${String(i + 1).padStart(2, '0')}`, downloads: 1 }));
  const w = weeklyBuckets(days);
  assert.equal(w.length, 2);
  assert.equal(w[0]?.downloads, 7);
  assert.equal(w[0]?.weekStart, '2026-02-03');
});

test('parseRepoRef accepts slugs and URLs and rejects junk', () => {
  assert.deepEqual(parseRepoRef('juspay/hyperswitch'), { owner: 'juspay', repo: 'hyperswitch' });
  assert.deepEqual(parseRepoRef('https://github.com/juspay/hyperswitch.git'), { owner: 'juspay', repo: 'hyperswitch' });
  assert.deepEqual(parseRepoRef('github.com/a/b/issues/3'), { owner: 'a', repo: 'b' });
  assert.deepEqual(parseRepoRef('a/b.js'), { owner: 'a', repo: 'b.js' });
  assert.throws(() => parseRepoRef('not a repo'));
  assert.throws(() => parseRepoRef('onlyowner'));
});
