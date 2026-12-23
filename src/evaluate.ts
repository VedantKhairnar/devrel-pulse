import type { MetricResult, Status } from './types.js';
import type { FirstResponseMetric } from './metrics/firstResponse.js';
import type { PrMergeMetric } from './metrics/prMerge.js';
import type { IssueCloseMetric } from './metrics/issueClose.js';
import type { FunnelMetric } from './metrics/funnel.js';
import type { ReleaseMetric } from './metrics/releases.js';
import type { BusFactorMetric } from './metrics/busFactor.js';
import type { StarGrowthMetric } from './metrics/stars.js';
import { statusFor, thresholds, type Threshold } from './playbook/thresholds.js';
import type { MetricKey } from './types.js';
import { formatHours } from './util.js';

export interface Metrics {
  issueResponse: FirstResponseMetric | null;
  prResponse: FirstResponseMetric | null;
  prMerge: PrMergeMetric | null;
  issueClose: IssueCloseMetric | null;
  funnel: FunnelMetric | null;
  releases: ReleaseMetric | null;
  busFactor: BusFactorMetric | null;
  stars: StarGrowthMetric | null;
}

const ORDER: Status[] = ['good', 'watch', 'problem'];
const worse = (a: Status, b: Status): Status => (ORDER.indexOf(a) >= ORDER.indexOf(b) ? a : b);

function unknown(key: MetricKey, label: string, unit: string, why: string): MetricResult {
  return { key, label, value: null, unit, display: 'n/a', status: 'unknown', detail: why, playId: key };
}

function responseResult(key: 'issue_first_response' | 'pr_first_response', label: string, m: FirstResponseMetric | null, o?: Overrides): MetricResult {
  const unit = thresholds[key].unit;
  if (!m) return unknown(key, label, unit, 'Data could not be collected (see warnings).');
  if (m.sampleSize === 0) return unknown(key, label, unit, 'No items in the sample window to judge.');
  let status: Status;
  let display: string;
  if (m.medianHours === null) {
    status = 'problem';
    display = 'no replies';
  } else {
    status = statusFor(key, m.medianHours, o);
    display = formatHours(m.medianHours);
  }
  // A good median can hide a pile of unanswered items.
  if (m.respondedPct !== null) {
    if (m.respondedPct < 50) status = worse(status, 'problem');
    else if (m.respondedPct < 80) status = worse(status, 'watch');
  }
  return {
    key,
    label,
    value: m.medianHours,
    unit,
    display,
    status,
    detail: `${m.responded} of ${m.sampleSize} sampled got a human reply (${m.respondedPct}%); ${m.within48hPct}% within 48h.`,
    playId: key,
  };
}

type Overrides = Partial<Record<MetricKey, Threshold>>;

export interface EvalContext {
  /** Days of PR history actually covered (shorter than the window when paging was capped). */
  prDays?: number;
  issueDays?: number;
  issuesDisabled?: boolean;
}

export function evaluate(m: Metrics, overrides?: Overrides, ctx: EvalContext = {}): MetricResult[] {
  const out: MetricResult[] = [];
  const prDays = ctx.prDays ?? 90;
  const issueDays = ctx.issueDays ?? 90;
  const noIssues = 'Issues are disabled on this repository.';

  out.push(ctx.issuesDisabled
    ? unknown('issue_first_response', 'Issue first response (median)', thresholds.issue_first_response.unit, noIssues)
    : responseResult('issue_first_response', 'Issue first response (median)', m.issueResponse, overrides));
  out.push(responseResult('pr_first_response', 'PR first response (median)', m.prResponse, overrides));

  if (!m.prMerge) out.push(unknown('pr_merge_time', 'PR time to merge (median)', thresholds.pr_merge_time.unit, 'Data could not be collected (see warnings).'));
  else if (m.prMerge.medianHoursToMerge === null)
    out.push(unknown('pr_merge_time', 'PR time to merge (median)', thresholds.pr_merge_time.unit, m.prMerge.opened ? `No PRs merged yet out of ${m.prMerge.opened} opened.` : 'No PRs opened in the window.'));
  else {
    const p = m.prMerge;
    out.push({
      key: 'pr_merge_time',
      label: 'PR time to merge (median)',
      value: p.medianHoursToMerge,
      unit: thresholds.pr_merge_time.unit,
      display: formatHours(p.medianHoursToMerge),
      status: statusFor('pr_merge_time', p.medianHoursToMerge as number, overrides),
      detail: `${p.opened} PRs opened, ${p.merged} merged, ${p.closedUnmerged} closed unmerged, ${p.stillOpen} open. Merge rate ${p.mergeRatePct ?? 'n/a'}%.`,
      playId: 'pr_merge_time',
    });
  }

  const closeLabel = `Issues closed (last ${issueDays} days)`;
  if (ctx.issuesDisabled) out.push(unknown('issue_close_rate', closeLabel, thresholds.issue_close_rate.unit, noIssues));
  else if (!m.issueClose) out.push(unknown('issue_close_rate', closeLabel, thresholds.issue_close_rate.unit, 'Data could not be collected (see warnings).'));
  else if (m.issueClose.closeRatePct === null) out.push(unknown('issue_close_rate', closeLabel, thresholds.issue_close_rate.unit, 'No issues opened in the window.'));
  else {
    const i = m.issueClose;
    out.push({
      key: 'issue_close_rate',
      label: closeLabel,
      value: i.closeRatePct,
      unit: thresholds.issue_close_rate.unit,
      display: `${i.closeRatePct}%`,
      status: statusFor('issue_close_rate', i.closeRatePct as number, overrides),
      detail: `${i.closed} of ${i.opened} issues opened in the window are closed${i.medianHoursToClose !== null ? `; median time to close ${formatHours(i.medianHoursToClose)}` : ''}.`,
      playId: 'issue_close_rate',
    });
  }

  const newLabel = `New contributors (last ${prDays} days)`;
  if (!m.funnel) out.push(unknown('new_contributors', newLabel, thresholds.new_contributors.unit, 'Data could not be collected (see warnings).'));
  else {
    const f = m.funnel;
    out.push({
      key: 'new_contributors',
      label: newLabel,
      value: f.firstTime,
      unit: thresholds.new_contributors.unit,
      display: String(f.firstTime),
      status: statusFor('new_contributors', f.firstTime, overrides),
      detail: `Funnel: ${f.firstTime} first-time, ${f.returning} returning outside contributors, ${f.core} labeled core, ${f.total} people total${f.unchecked ? `; ${f.unchecked} not checked` : ''}.`,
      playId: 'new_contributors',
    });
  }

  if (!m.releases) out.push(unknown('release_cadence', 'Days since last release', thresholds.release_cadence.unit, 'Data could not be collected (see warnings).'));
  else if (m.releases.daysSinceLast === null) out.push(unknown('release_cadence', 'Days since last release', thresholds.release_cadence.unit, 'No GitHub Releases published (tags alone are not counted).'));
  else {
    const r = m.releases;
    out.push({
      key: 'release_cadence',
      label: 'Days since last release',
      value: r.daysSinceLast,
      unit: thresholds.release_cadence.unit,
      display: `${r.daysSinceLast} days`,
      status: statusFor('release_cadence', r.daysSinceLast as number, overrides),
      detail: `Last: ${r.lastTag}. ${r.last365d} releases in 12 months${r.medianIntervalDays !== null ? `, median gap ${r.medianIntervalDays} days` : ''}.`,
      playId: 'release_cadence',
    });
  }

  if (!m.busFactor || m.busFactor.busFactor === null) out.push(unknown('bus_factor', 'Bus factor', thresholds.bus_factor.unit, 'Data could not be collected (see warnings).'));
  else {
    const b = m.busFactor;
    out.push({
      key: 'bus_factor',
      label: 'Bus factor',
      value: b.busFactor,
      unit: thresholds.bus_factor.unit,
      display: String(b.busFactor),
      status: statusFor('bus_factor', b.busFactor as number, overrides),
      detail: `${b.busFactor} contributor(s) account for 50% of commits across ${b.contributorsConsidered} listed contributors. Top: ${b.topContributors.slice(0, 3).map((c) => `${c.login} ${c.sharePct}%`).join(', ')}.`,
      playId: 'bus_factor',
    });
  }

  if (!m.stars || m.stars.growth90dPct === null) out.push(unknown('star_growth', 'Star growth (90 days, estimated)', thresholds.star_growth.unit, m.stars ? 'Not enough sampled history to estimate 90-day growth.' : 'Data could not be collected (see warnings).'));
  else {
    const s = m.stars;
    out.push({
      key: 'star_growth',
      label: 'Star growth (90 days, estimated)',
      value: s.growth90dPct,
      unit: thresholds.star_growth.unit,
      display: `+${s.gain90d?.toLocaleString('en-US')} (${s.growth90dPct}%)`,
      status: statusFor('star_growth', s.growth90dPct as number, overrides),
      detail: `About +${s.gain30d?.toLocaleString('en-US')} in the last 30 days, estimated from ${s.sampledPoints} sampled points of a ${s.totalStars.toLocaleString('en-US')}-star history.`,
      playId: 'star_growth',
    });
  }

  return out;
}
