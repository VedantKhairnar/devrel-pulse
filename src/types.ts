export type Status = 'good' | 'watch' | 'problem' | 'unknown';

export type MetricKey =
  | 'issue_first_response'
  | 'pr_first_response'
  | 'pr_merge_time'
  | 'issue_close_rate'
  | 'new_contributors'
  | 'release_cadence'
  | 'bus_factor'
  | 'star_growth';

export interface RepoInfo {
  owner: string;
  repo: string;
  fullName: string;
  description: string | null;
  url: string;
  stars: number;
  forks: number;
  openIssues: number;
  createdAt: string;
  pushedAt: string | null;
  language: string | null;
  license: string | null;
  archived: boolean;
  hasIssues: boolean;
}

/** A pull request, reduced to the fields metrics need. */
export interface PullLite {
  number: number;
  author: string;
  authorType?: string;
  /** GitHub author_association: OWNER, MEMBER, COLLABORATOR, CONTRIBUTOR, FIRST_TIME_CONTRIBUTOR, FIRST_TIMER, NONE */
  association: string;
  createdAt: string;
  closedAt: string | null;
  mergedAt: string | null;
}

export interface IssueLite {
  number: number;
  author: string;
  authorType?: string;
  createdAt: string;
  closedAt: string | null;
}

export interface ResponseEvent {
  at: string;
  author: string;
  authorType?: string;
}

export interface ResponseItem {
  number: number;
  author: string;
  authorType?: string;
  createdAt: string;
  events: ResponseEvent[];
}

export interface ReleaseLite {
  tag: string;
  publishedAt: string;
  prerelease: boolean;
  draft: boolean;
}

export interface ContributorLite {
  login: string;
  contributions: number;
  type?: string;
}

export interface StarSample {
  /** 1-based position of this stargazer in the full stargazer list (oldest first). */
  index: number;
  starredAt: string;
}

export interface StarPoint {
  date: string;
  stars: number;
}

export interface HnHit {
  id: string;
  title: string;
  url: string;
  hnUrl: string;
  points: number;
  comments: number;
  date: string;
}

export interface MetricResult {
  key: MetricKey;
  label: string;
  /** Numeric value used for the status, null when unavailable. */
  value: number | null;
  unit: string;
  display: string;
  status: Status;
  detail: string;
  /** Playbook play that applies when status is watch/problem. */
  playId: MetricKey;
}
