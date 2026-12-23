/** Deterministic mock of the GitHub, Hacker News and npm APIs for a fictional repo acme/widget. */
export const NOW = new Date('2026-03-01T00:00:00Z');

function json(data: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', ...headers } });
}

const u = (login: string, type = 'User') => ({ login, type });

const pulls = [
  { number: 106, user: u('dave'), author_association: 'NONE', created_at: '2026-02-25T00:00:00Z', closed_at: null, merged_at: null },
  { number: 105, user: u('dependabot[bot]', 'Bot'), author_association: 'NONE', created_at: '2026-02-01T00:00:00Z', closed_at: '2026-02-02T00:00:00Z', merged_at: '2026-02-02T00:00:00Z' },
  { number: 101, user: u('alice'), author_association: 'OWNER', created_at: '2026-02-20T00:00:00Z', closed_at: '2026-02-21T00:00:00Z', merged_at: '2026-02-21T00:00:00Z' },
  { number: 102, user: u('bob'), author_association: 'FIRST_TIME_CONTRIBUTOR', created_at: '2026-02-10T00:00:00Z', closed_at: '2026-02-17T00:00:00Z', merged_at: '2026-02-17T00:00:00Z' },
  { number: 104, user: u('carol'), author_association: 'FIRST_TIME_CONTRIBUTOR', created_at: '2026-01-20T00:00:00Z', closed_at: '2026-01-25T00:00:00Z', merged_at: null },
  { number: 103, user: u('bob'), author_association: 'CONTRIBUTOR', created_at: '2026-01-10T00:00:00Z', closed_at: '2026-01-12T00:00:00Z', merged_at: '2026-01-12T00:00:00Z' },
  { number: 90, user: u('alice'), author_association: 'OWNER', created_at: '2025-10-01T00:00:00Z', closed_at: '2025-10-02T00:00:00Z', merged_at: '2025-10-02T00:00:00Z' },
];

const issues = [
  { number: 6, user: u('ivan'), created_at: '2026-02-28T20:00:00Z', closed_at: null, comments: 0 },
  { number: 101, user: u('alice'), created_at: '2026-02-20T00:00:00Z', closed_at: '2026-02-21T00:00:00Z', comments: 1, pull_request: {} },
  { number: 1, user: u('erin'), created_at: '2026-02-24T00:00:00Z', closed_at: '2026-02-26T00:00:00Z', comments: 1 },
  { number: 2, user: u('frank'), created_at: '2026-02-15T00:00:00Z', closed_at: null, comments: 1 },
  { number: 5, user: u('dependabot[bot]', 'Bot'), created_at: '2026-01-15T00:00:00Z', closed_at: null, comments: 0 },
  { number: 3, user: u('gina'), created_at: '2026-01-05T00:00:00Z', closed_at: null, comments: 0 },
  { number: 4, user: u('hank'), created_at: '2026-01-02T00:00:00Z', closed_at: '2026-01-03T00:00:00Z', comments: 2 },
];

const issueComments: Record<string, unknown[]> = {
  '1': [{ created_at: '2026-02-24T06:00:00Z', user: u('alice') }],
  '2': [{ created_at: '2026-02-18T00:00:00Z', user: u('alice') }],
  '4': [{ created_at: '2026-01-02T01:00:00Z', user: u('hank') }, { created_at: '2026-01-02T02:00:00Z', user: u('github-actions[bot]', 'Bot') }],
  '101': [{ created_at: '2026-02-20T10:00:00Z', user: u('alice') }],
  '102': [{ created_at: '2026-02-10T10:00:00Z', user: u('alice') }],
  '104': [{ created_at: '2026-01-24T04:00:00Z', user: u('alice') }],
};
const reviews: Record<string, unknown[]> = {
  '101': [{ submitted_at: '2026-02-20T02:00:00Z', user: u('bob') }],
};

const contributors = [
  { login: 'alice', contributions: 60, type: 'User' },
  { login: 'dependabot[bot]', contributions: 50, type: 'Bot' },
  { login: 'bob', contributions: 20, type: 'User' },
  { login: 'carol', contributions: 10, type: 'User' },
  { login: 'dave', contributions: 10, type: 'User' },
];

const releases = [
  { tag_name: 'v1.3.0-rc.1', published_at: '2026-02-20T00:00:00Z', prerelease: true, draft: false },
  { tag_name: 'v1.2.0', published_at: '2026-02-10T00:00:00Z', prerelease: false, draft: false },
  { tag_name: 'v1.1.0', published_at: '2026-01-10T00:00:00Z', prerelease: false, draft: false },
  { tag_name: 'v1.0.0', published_at: '2025-12-01T00:00:00Z', prerelease: false, draft: false },
  { tag_name: 'v9.9.9', published_at: null, prerelease: false, draft: true },
];

const STARS = 450;
const STAR_START = Date.parse('2025-06-01T00:00:00Z');
const starDate = (i: number) => new Date(STAR_START + i * 0.6 * 86_400_000).toISOString();

export interface MockOptions {
  /** After this many GitHub calls, every GitHub call returns a rate-limit 403. */
  rateLimitAfter?: number;
  /** Make the stargazers endpoint answer 404 (seen on real large repos). */
  noStargazers?: boolean;
  /** Report has_issues=false and 410 on the issues endpoint. */
  issuesDisabled?: boolean;
  /** Record of requested URLs. */
  log?: string[];
}

export function makeMockFetch(opts: MockOptions = {}): typeof fetch {
  let ghCalls = 0;
  return (async (input: string | URL | Request) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    opts.log?.push(url.pathname + url.search);

    if (url.host === 'api.github.com') {
      ghCalls++;
      if (opts.rateLimitAfter !== undefined && ghCalls > opts.rateLimitAfter) {
        return json({ message: 'API rate limit exceeded' }, 403, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(Math.floor(NOW.getTime() / 1000) + 1800) });
      }
      const p = url.pathname;
      if (p === '/repos/acme/widget') {
        return json({
          full_name: 'acme/widget', description: 'A <widget> toolkit & more', html_url: 'https://github.com/acme/widget', stargazers_count: STARS,
          forks_count: 40, open_issues_count: 12, created_at: '2025-06-01T00:00:00Z', pushed_at: '2026-02-27T00:00:00Z', language: 'TypeScript',
          license: { spdx_id: 'MIT' }, archived: false, has_issues: !opts.issuesDisabled,
        });
      }
      if (p === '/repos/acme/missing') return json({ message: 'Not Found' }, 404);
      if (p === '/repos/acme/widget/pulls') return json(pulls);
      if (p === '/repos/acme/widget/issues') return opts.issuesDisabled ? json({ message: 'Issues are disabled for this repo' }, 410) : json(issues);
      if (p === '/repos/acme/widget/commits') {
        // bob has history before the window; everybody else does not
        return json(url.searchParams.get('author') === 'bob' ? [{ sha: 'abc' }] : []);
      }
      if (p === '/repos/acme/widget/contributors') return json(contributors);
      if (p === '/repos/acme/widget/releases') return json(releases);
      if (p === '/repos/acme/widget/stargazers' && opts.noStargazers) return json({ message: 'Not Found' }, 404);
      if (p === '/repos/acme/widget/stargazers') {
        const page = Number(url.searchParams.get('page') ?? 1);
        const per = Number(url.searchParams.get('per_page') ?? 100);
        const start = (page - 1) * per + 1;
        const end = Math.min(STARS, page * per);
        const items = [];
        for (let i = start; i <= end; i++) items.push({ starred_at: starDate(i), user: u(`user${i}`) });
        return json(items);
      }
      let m = /^\/repos\/acme\/widget\/issues\/(\d+)\/comments$/.exec(p);
      if (m) return json(issueComments[m[1] as string] ?? []);
      m = /^\/repos\/acme\/widget\/pulls\/(\d+)\/reviews$/.exec(p);
      if (m) return json(reviews[m[1] as string] ?? []);
      return json({ message: 'unmocked ' + p }, 500);
    }

    if (url.host === 'hn.algolia.com') {
      if (url.searchParams.get('restrictSearchableAttributes') === 'url') {
        return json({
          hits: [
            { objectID: '111', title: 'Show HN: Widget, a toolkit', url: 'https://github.com/acme/widget', points: 120, num_comments: 30, created_at: '2025-09-01T12:00:00Z' },
            { objectID: '222', title: 'Different repo', url: 'https://github.com/acme/widget-extra', points: 300, num_comments: 5, created_at: '2025-10-01T12:00:00Z' },
            { objectID: '333', title: 'Tiny post', url: 'https://github.com/acme/widget/', points: 2, num_comments: 0, created_at: '2025-11-01T12:00:00Z' },
          ],
        });
      }
      return json({ nbHits: 7, hits: [] });
    }

    if (url.host === 'api.npmjs.org') {
      if (url.pathname.includes('/point/last-week/')) return json({ downloads: 1234 });
      if (url.pathname.includes('/point/last-month/')) return json({ downloads: 5000 });
      const days = Array.from({ length: 365 }, (_, i) => ({ day: new Date(Date.parse('2025-03-02') + i * 86_400_000).toISOString().slice(0, 10), downloads: 10 }));
      return json({ downloads: days });
    }
    return json({ message: 'unexpected host ' + url.host }, 500);
  }) as typeof fetch;
}
