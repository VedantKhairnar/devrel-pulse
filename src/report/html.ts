import type { Report } from '../analyze.js';
import type { HnHit, MetricResult, StarPoint } from '../types.js';
import { escapeHtml as esc } from '../util.js';
import { plays } from '../playbook/index.js';

const STATUS_LABEL = { good: 'Good', watch: 'Watch', problem: 'Needs work', unknown: 'No data' } as const;

const CSS = `
:root{--ink:#14181f;--muted:#5b6472;--line:#e3e7ee;--bg:#f6f7f9;--card:#fff;--good:#1a7f4b;--watch:#a86400;--problem:#b3261e;--unknown:#6b7280;--accent:#2457d6}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}
main{max-width:980px;margin:0 auto;padding:32px 20px 64px}h1{font-size:28px;margin:0 0 4px}h2{font-size:20px;margin:36px 0 12px}h3{font-size:16px;margin:0 0 6px}
a{color:var(--accent)}.muted{color:var(--muted)}.sub{margin:0 0 16px;color:var(--muted)}
.stats{display:flex;flex-wrap:wrap;gap:8px 20px;margin:12px 0 0;color:var(--muted)}.stats b{color:var(--ink)}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:12px}
.card{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:14px 16px}
.card .val{font-size:24px;font-weight:650;margin:2px 0 4px}.card .det{font-size:13px;color:var(--muted)}
.pill{display:inline-block;font-size:12px;font-weight:600;padding:1px 8px;border-radius:999px;color:#fff}
.pill.good{background:var(--good)}.pill.watch{background:var(--watch)}.pill.problem{background:var(--problem)}.pill.unknown{background:var(--unknown)}
.card .lbl{display:flex;justify-content:space-between;align-items:center;gap:8px;font-weight:600}
.panel{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:16px}
table{border-collapse:collapse;width:100%}th,td{text-align:left;padding:6px 8px;border-bottom:1px solid var(--line);font-size:14px}th{color:var(--muted);font-weight:600}
.bar{display:flex;height:22px;border-radius:6px;overflow:hidden;background:var(--line);margin:8px 0}.bar span{display:block}
.legend{display:flex;gap:16px;flex-wrap:wrap;font-size:13px;color:var(--muted)}.dot{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:6px}
.play{background:var(--card);border:1px solid var(--line);border-left:4px solid var(--accent);border-radius:8px;padding:14px 16px;margin-bottom:12px}
.play ol{margin:8px 0 8px 20px;padding:0}.play .why{margin:0 0 4px}.play .cav{font-size:13px;color:var(--muted);margin:6px 0 0}
.note{background:#fff8e6;border:1px solid #f1d58a;border-radius:8px;padding:10px 14px;font-size:14px;margin:8px 0}
ul.tight{margin:6px 0 0 18px;padding:0}footer{margin-top:40px;color:var(--muted);font-size:13px}
svg text{font:11px -apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;fill:#5b6472}
`;

export function renderHtml(r: Report): string {
  const repo = r.repo;
  const date = r.generatedAt.slice(0, 10);
  const cards = r.results.map(card).join('\n');
  const recommended = r.recommendedPlays.length
    ? r.recommendedPlays.map(playHtml).join('\n')
    : '<p class="muted">Every measured metric is in a healthy range. Re-run in a month; the plays below are still available for reference.</p>';
  const otherPlays = Object.values(plays).filter((p) => !r.recommendedPlays.some((x) => x.id === p.id));
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>DevRel Pulse: ${esc(repo.fullName)}</title><style>${CSS}</style></head>
<body><main>
<h1><a href="${esc(repo.url)}">${esc(repo.fullName)}</a></h1>
<p class="sub">${esc(repo.description ?? 'No description')}</p>
<div class="stats"><span><b>${repo.stars.toLocaleString('en-US')}</b> stars</span><span><b>${repo.forks.toLocaleString('en-US')}</b> forks</span><span><b>${repo.openIssues.toLocaleString('en-US')}</b> open issues + PRs</span>${repo.language ? `<span>${esc(repo.language)}</span>` : ''}${repo.license ? `<span>${esc(repo.license)}</span>` : ''}<span>created ${esc(repo.createdAt.slice(0, 10))}</span></div>
<p class="muted" style="margin-top:12px">Community health report generated ${esc(date)}. Window: last ${r.windowDays} days unless noted. Public data only.</p>
${r.warnings.length ? `<div class="note"><b>Some data could not be collected:</b><ul class="tight">${r.warnings.map((w) => `<li>${esc(w)}</li>`).join('')}</ul></div>` : ''}

<h2>Health at a glance</h2>
<div class="grid">${cards}</div>

<h2>Stars over time</h2>
<div class="panel">${starChart(r.timeline.stars, r.timeline.hn)}
${r.timeline.stars.length > 1 ? `<p class="muted" style="margin:8px 0 0;font-size:13px">${r.timeline.hn.length ? 'Orange markers are Hacker News submissions of this repo (5+ points). ' : ''}The curve is sampled and interpolated, so treat short spikes as approximate.</p>` : '<p class="muted" style="margin:8px 0 0;font-size:13px">Hacker News dates cannot be placed on a timeline without star history; see the Hacker News section below.</p>'}</div>

${funnelSection(r)}
${hnSection(r)}
${npmSection(r)}

<h2>What to do next</h2>
${recommended}
${otherPlays.length ? `<details><summary class="muted">Plays for metrics already in good shape</summary><div style="margin-top:12px">${otherPlays.map(playHtml).join('\n')}</div></details>` : ''}

<h2>How this was measured</h2>
<div class="panel"><ul class="tight">
<li>Data comes from the public GitHub REST API${r.authenticated ? ' (authenticated, higher rate limit)' : ' (unauthenticated, 60 requests per hour)'}, Hacker News (Algolia) and npm. ${r.githubRequests} GitHub requests were made.</li>
${r.limits.map((l) => `<li>${esc(l)}</li>`).join('')}
<li>Statuses use rule-of-thumb thresholds (see <code>src/playbook/thresholds.ts</code>), not universal standards. Use them to start a conversation, not to grade a team.</li>
</ul></div>
<footer>Generated by <b>DevRel Pulse</b> v0 (open source, MIT).</footer>
</main></body></html>`;
}

function card(m: MetricResult): string {
  const link = m.status === 'watch' || m.status === 'problem' ? ` <a href="#play-${esc(m.playId)}">play</a>` : '';
  return `<div class="card"><div class="lbl"><span>${esc(m.label)}</span><span class="pill ${m.status}">${STATUS_LABEL[m.status]}</span></div>
<div class="val">${esc(m.display)}</div><div class="det">${esc(m.detail)}${link}</div></div>`;
}

function playHtml(p: { id: string; title: string; why: string; steps: string[]; effort: string; caveat: string }): string {
  return `<div class="play" id="play-${esc(p.id)}"><h3>${esc(p.title)} <span class="muted" style="font-weight:400">(${esc(p.effort)})</span></h3>
<p class="why">${esc(p.why)}</p><ol>${p.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol><p class="cav">Caveat: ${esc(p.caveat)}</p></div>`;
}

function funnelSection(r: Report): string {
  const f = r.metrics.funnel;
  if (!f) return '';
  const total = Math.max(1, f.total);
  const seg = (n: number, color: string) => `<span style="width:${(n / total) * 100}%;background:${color}"></span>`;
  return `<h2>Contributor funnel (PR authors, last ${r.windowDays} days)</h2><div class="panel">
<div class="bar">${seg(f.firstTime, '#2457d6')}${seg(f.returning, '#1a7f4b')}${seg(f.core, '#8a94a6')}${seg(f.unchecked, '#d3d8e0')}</div>
<div class="legend"><span><i class="dot" style="background:#2457d6"></i>${f.firstTime} first-time</span><span><i class="dot" style="background:#1a7f4b"></i>${f.returning} returning outside contributors</span><span><i class="dot" style="background:#8a94a6"></i>${f.core} labeled core (owners, members, collaborators)</span>${f.unchecked ? `<span><i class="dot" style="background:#d3d8e0"></i>${f.unchecked} not checked</span>` : ''}</div>
<p class="muted" style="margin:8px 0 0;font-size:13px">First-time means no commits before the window (or GitHub's first-time label). Team members with private org membership show as returning, not core. Bots are excluded. ${f.returningSharePct !== null ? `${f.returningSharePct}% of outside contributors had contributed before.` : ''}</p></div>`;
}

function hnSection(r: Report): string {
  if (!r.hn) return '';
  const rows = r.hn.submissions.slice(0, 8)
    .map((h) => `<tr><td>${esc(h.date.slice(0, 10))}</td><td><a href="${esc(h.hnUrl)}">${esc(h.title)}</a></td><td>${h.points}</td><td>${h.comments}</td></tr>`)
    .join('');
  return `<h2>Hacker News</h2><div class="panel">${rows
    ? `<table><tr><th>Date</th><th>Submission</th><th>Points</th><th>Comments</th></tr>${rows}</table>`
    : '<p class="muted" style="margin:0">No Hacker News submissions link to this repo.</p>'}
<p class="muted" style="margin:8px 0 0;font-size:13px">${r.hn.submissions.length} submission(s) linking to the repo; about ${r.hn.mentionCount.toLocaleString('en-US')} story or comment mention(s) of "${esc(r.repo.fullName)}" in text.</p></div>`;
}

function npmSection(r: Report): string {
  if (!r.npm) return '';
  const w = r.npm.weekly;
  return `<h2>npm downloads: ${esc(r.npm.package)}</h2><div class="panel">
<div class="stats" style="margin:0 0 8px"><span><b>${r.npm.lastWeek.toLocaleString('en-US')}</b> last week</span><span><b>${r.npm.lastMonth.toLocaleString('en-US')}</b> last month</span></div>
${w.length > 1 ? sparkline(w.map((x) => x.downloads), 760, 80) : ''}
<p class="muted" style="margin:8px 0 0;font-size:13px">Weekly downloads over the last year. npm counts include CI and mirrors, so read it as a trend, not a user count.</p></div>`;
}

function sparkline(values: number[], w: number, h: number): string {
  const max = Math.max(1, ...values);
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * (w - 8) + 4).toFixed(1)},${(h - 6 - (v / max) * (h - 14)).toFixed(1)}`).join(' ');
  return `<svg viewBox="0 0 ${w} ${h}" width="100%" role="img" aria-label="weekly downloads"><polyline points="${pts}" fill="none" stroke="#2457d6" stroke-width="2"/></svg>`;
}

function starChart(curve: StarPoint[], hn: HnHit[]): string {
  if (curve.length < 2) return '<p class="muted" style="margin:0">Not enough star history to draw a chart.</p>';
  const W = 760, H = 240, L = 52, R = 14, T = 14, B = 28;
  const t0 = new Date((curve[0] as StarPoint).date).getTime();
  const t1 = new Date((curve[curve.length - 1] as StarPoint).date).getTime();
  const maxS = Math.max(...curve.map((p) => p.stars), 1);
  const x = (t: number) => L + ((t - t0) / Math.max(1, t1 - t0)) * (W - L - R);
  const y = (s: number) => T + (1 - s / maxS) * (H - T - B);
  const pts = curve.map((p) => `${x(new Date(p.date).getTime()).toFixed(1)},${y(p.stars).toFixed(1)}`).join(' ');
  const yAt = (t: number) => {
    for (let i = 1; i < curve.length; i++) {
      const a = curve[i - 1] as StarPoint, b = curve[i] as StarPoint;
      const ta = new Date(a.date).getTime(), tb = new Date(b.date).getTime();
      if (t >= ta && t <= tb) return tb === ta ? b.stars : a.stars + ((b.stars - a.stars) * (t - ta)) / (tb - ta);
    }
    return 0;
  };
  const marks = hn
    .filter((h) => { const t = new Date(h.date).getTime(); return t >= t0 && t <= t1; })
    .map((h) => {
      const t = new Date(h.date).getTime();
      const cx = x(t).toFixed(1);
      return `<g><title>${esc(`${h.date.slice(0, 10)}: ${h.title} (${h.points} points on Hacker News)`)}</title><line x1="${cx}" x2="${cx}" y1="${T}" y2="${H - B}" stroke="#e8890c" stroke-dasharray="3 3"/><circle cx="${cx}" cy="${y(yAt(t)).toFixed(1)}" r="5" fill="#e8890c"/></g>`;
    }).join('');
  const dots = curve.map((p) => `<circle cx="${x(new Date(p.date).getTime()).toFixed(1)}" cy="${y(p.stars).toFixed(1)}" r="2" fill="#2457d6"/>`).join('');
  const yTicks = [0, 0.5, 1].map((f) => `<text x="${L - 6}" y="${(y(maxS * f) + 4).toFixed(1)}" text-anchor="end">${Math.round(maxS * f).toLocaleString('en-US')}</text><line x1="${L}" x2="${W - R}" y1="${y(maxS * f).toFixed(1)}" y2="${y(maxS * f).toFixed(1)}" stroke="#e3e7ee"/>`).join('');
  const xTicks = [0, 0.5, 1].map((f, i) => {
    const t = t0 + (t1 - t0) * f;
    return `<text x="${x(t).toFixed(1)}" y="${H - 8}" text-anchor="${i === 0 ? 'start' : i === 2 ? 'end' : 'middle'}">${new Date(t).toISOString().slice(0, 10)}</text>`;
  }).join('');
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Cumulative stars over time">${yTicks}<polyline points="${pts}" fill="none" stroke="#2457d6" stroke-width="2"/>${dots}${marks}${xTicks}</svg>`;
}
