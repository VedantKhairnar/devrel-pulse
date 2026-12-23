export type GitHubErrorKind = 'rate_limit' | 'not_found' | 'forbidden' | 'http' | 'network';

export class GitHubError extends Error {
  constructor(
    message: string,
    public kind: GitHubErrorKind,
    public status?: number,
    public resetAt?: Date,
  ) {
    super(message);
    this.name = 'GitHubError';
  }
}

export interface GitHubClientOptions {
  token?: string;
  fetchFn?: typeof fetch;
  baseUrl?: string;
}

export interface GetResult<T> {
  data: T;
  link: string | null;
}

/** Minimal GitHub REST client: fetch only, token optional, rate limits turned into readable errors. */
export class GitHubClient {
  readonly token: string | undefined;
  private fetchFn: typeof fetch;
  private baseUrl: string;
  requests = 0;

  constructor(opts: GitHubClientOptions = {}) {
    this.token = opts.token || undefined;
    this.fetchFn = opts.fetchFn ?? fetch;
    this.baseUrl = opts.baseUrl ?? 'https://api.github.com';
  }

  async get<T>(path: string, params: Record<string, string | number | undefined> = {}, accept = 'application/vnd.github+json'): Promise<GetResult<T>> {
    const url = new URL(path.startsWith('http') ? path : `${this.baseUrl}${path}`);
    for (const [k, v] of Object.entries(params)) if (v !== undefined) url.searchParams.set(k, String(v));
    const headers: Record<string, string> = {
      Accept: accept,
      'User-Agent': 'devrel-pulse',
      'X-GitHub-Api-Version': '2022-11-28',
    };
    if (this.token) headers.Authorization = `Bearer ${this.token}`;

    let res: Response;
    this.requests++;
    try {
      res = await this.fetchFn(url.toString(), { headers });
    } catch (e) {
      throw new GitHubError(`Could not reach GitHub: ${(e as Error).message}`, 'network');
    }

    if (res.status === 204) return { data: [] as T, link: null };
    if (res.ok) return { data: (await res.json()) as T, link: res.headers.get('link') };

    const remaining = res.headers.get('x-ratelimit-remaining');
    const reset = res.headers.get('x-ratelimit-reset');
    const resetAt = reset ? new Date(Number(reset) * 1000) : undefined;
    let body = '';
    try {
      body = await res.text();
    } catch {
      /* ignore */
    }
    if ((res.status === 403 || res.status === 429) && (remaining === '0' || /rate limit/i.test(body))) {
      const when = resetAt ? ` Limit resets at ${resetAt.toISOString().slice(11, 16)} UTC.` : '';
      const hint = this.token
        ? 'The provided GITHUB_TOKEN is out of requests.'
        : 'Unauthenticated requests are limited to 60 per hour. Set GITHUB_TOKEN (a token with no scopes is enough for public repos) to get 5,000 per hour.';
      throw new GitHubError(`GitHub API rate limit reached. ${hint}${when}`, 'rate_limit', res.status, resetAt);
    }
    if (res.status === 404) throw new GitHubError(`Not found: ${url.pathname}. Check the owner/repo spelling (private repos need a token with access).`, 'not_found', 404);
    if (res.status === 401) throw new GitHubError('GitHub rejected the token (401). Check GITHUB_TOKEN.', 'forbidden', 401);
    if (res.status === 403) throw new GitHubError(`GitHub refused the request (403) for ${url.pathname}.`, 'forbidden', 403);
    throw new GitHubError(`GitHub returned HTTP ${res.status} for ${url.pathname}.`, 'http', res.status);
  }

  /** Follow pages until `stop(items)` returns true, a page is short, or maxPages is reached. */
  async paginate<T>(
    path: string,
    params: Record<string, string | number | undefined>,
    maxPages: number,
    stop?: (pageItems: T[]) => boolean,
  ): Promise<{ items: T[]; truncated: boolean }> {
    const perPage = Number(params.per_page ?? 100);
    const items: T[] = [];
    let truncated = false;
    for (let page = 1; page <= maxPages; page++) {
      const { data } = await this.get<T[]>(path, { ...params, per_page: perPage, page });
      items.push(...data);
      if (data.length < perPage) return { items, truncated: false };
      if (stop?.(data)) return { items, truncated: false };
      if (page === maxPages) truncated = true;
    }
    return { items, truncated };
  }
}

export function parseLastPage(link: string | null): number | null {
  if (!link) return null;
  const m = /<[^>]*[?&]page=(\d+)[^>]*>;\s*rel="last"/.exec(link);
  return m ? Number(m[1]) : null;
}
