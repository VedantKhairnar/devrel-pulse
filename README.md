# DevRel Pulse

Community and adoption health for any public GitHub repo. Paste `owner/repo`, get a report. No signup, no dashboard to host, public data only.

Open-source DevRel is usually judged by stars, but stars are attention, not a community. Pulse looks at the things that decide whether attention turns into one: how fast newcomers get a reply, how long a PR takes to merge, whether first-time contributors come back, how often you ship, and how many people the project depends on. Each metric gets a status (good / watch / needs work) and a short, practical **play** you can start this week.

> **Status: v0.** A working CLI, HTML/JSON report and MCP server built on live GitHub, Hacker News and npm data. It is not a hosted product yet. See [Known limits](#known-limits-v0) and the [roadmap](#roadmap).

Example output on a real project: [docs/examples/hyperswitch.html](docs/examples/hyperswitch.html) ([JSON](docs/examples/hyperswitch.json)), generated 2026-12-23. Open the HTML file in a browser.

## Quickstart

```bash
git clone <this repo> && cd devrel-pulse
npm install
npm run build

# optional but recommended: a GitHub token (no scopes needed for public repos)
export GITHUB_TOKEN=ghp_xxx

node dist/cli.js report juspay/hyperswitch --npm @juspay-tech/hyper-js --out report.html --json
```

Without a token GitHub allows 60 requests per hour. Pulse then reads smaller samples and tells you what it skipped; if the limit runs out it reports which sections are missing instead of failing. With a token you get 5,000 per hour and fuller samples.

```
pulse report <owner/repo | github url> [options]
  --out <file>      HTML path (default pulse-<owner>-<repo>.html)
  --json            also write <out>.json; without --out, print JSON to stdout only
  --npm <package>   include npm download counts
  --window <days>   look-back window (default 90)
  --sample <n>      issues/PRs sampled for first-response time (25 with token, 8 without)
  --star-pages <n>  stargazer pages sampled for the star curve (12 with token, 6 without)
  --no-hn           skip Hacker News
pulse mcp           start the MCP server on stdio
```

## What it measures

Definitions are CHAOSS-inspired. All metrics are pure functions in [`src/metrics/`](src/metrics) with unit tests.

| Metric | Definition | Default status thresholds |
|---|---|---|
| Issue / PR first response | Median hours from opening to the first reply by a human other than the author (bots ignored; PR reviews count). Items younger than 48h with no reply are not judged yet. A median can look fine while most items are ignored, so the share that got any reply also lowers the status (under 80% = watch, under 50% = needs work). | good ≤ 48h, watch ≤ 7 days |
| PR time to merge | Median hours from opening to merge, for PRs merged from those opened in the window. Merge rate shown alongside. | good ≤ 7 days, watch ≤ 21 days |
| Issues closed | Share of issues opened in the window that are closed now. | good ≥ 50%, watch ≥ 30% |
| New contributors | People whose first PR landed in the window: no commits before the window, or GitHub's first-time label. Also shown: returning outside contributors and labeled core. | good ≥ 5, watch ≥ 1 |
| Release cadence | Days since the last published (non-draft, non-prerelease) GitHub Release; median gap between the last 20. | good ≤ 45 days, watch ≤ 120 days |
| Bus factor | Smallest number of contributors covering 50% of commits (all-time, top 200 by commits, bots excluded). | good ≥ 5, watch ≥ 3 |
| Star growth | Stars gained over 30/90 days, estimated from sampled stargazer pages, with Hacker News submission dates marked on the timeline. | good ≥ 2% / 90d, watch ≥ 0.5% |

Thresholds are rules of thumb for a typical active project, not standards. A hobby repo and a platform with a full-time team should not be judged alike. Edit [`src/playbook/thresholds.ts`](src/playbook/thresholds.ts) or pass overrides to `analyzeRepo`.

### The playbook

Every metric maps to one play in [`src/playbook/plays.ts`](src/playbook/plays.ts): why it matters, 4-5 concrete steps, rough effort and an honest caveat. The report lists the plays for metrics rated watch or needs work, worst first.

## MCP server

`pulse mcp` serves two tools over stdio so an agent can answer "how healthy is this repo?":

| Tool | Input | Returns |
|---|---|---|
| `repo_health` | `repo` (owner/repo or URL), optional `npm` | metrics with value, status and detail; metrics needing attention; Hacker News; limits and warnings |
| `repo_playbook` | optional `repo`, optional `metric` | plays for the repo's weak metrics, one play, or all plays (no network without `repo`) |

Claude Desktop / Claude Code style config:

```json
{
  "mcpServers": {
    "devrel-pulse": {
      "command": "node",
      "args": ["/absolute/path/to/devrel-pulse/dist/cli.js", "mcp"],
      "env": { "GITHUB_TOKEN": "ghp_xxx" }
    }
  }
}
```

## Development

```bash
npm test          # 33 tests: metrics, thresholds, playbook mapping, HTML report, rate limits, MCP end to end
npm run typecheck
npm run build
```

Tests run against a deterministic mock of the GitHub, Hacker News and npm APIs (`tests/helpers.ts`), including the MCP integration test, which talks to the server through the SDK client. Nothing in the test suite touches the network.

## Known limits (v0)

- **Sampling.** First-response times read the comments of a sample of items (25 issues and 25 PRs with a token), spread evenly across the window. Every report lists what was sampled.
- **Window.** PR and issue lists are read newest first up to a page cap (25 pages of 100 with a token, 3 without). On very busy repos the window may be shorter than 90 days; the card labels and the "How this was measured" section say so.
- **Star history is currently unavailable on most repos.** The star curve needs GitHub's stargazers list. When this was tested on 2026-12-23 the endpoint returned 404 for every repo with stars that I tried, including small ones, so the star-growth card shows "No data" rather than a guess. The code path (sampled stargazer pages, interpolation, Hacker News markers on the chart) is implemented and tested against the mock, but has not been verified on live data. The public GH Archive dataset undercounts recent star events badly, so I did not use it as a stand-in.
- **Contributor tiers.** Team members whose organization membership is private appear as returning contributors, not core. Prior-commit lookups are capped (120 authors with a token); the rest are shown as "unchecked".
- **Bus factor** uses all-time commit counts of the top 200 contributors and ignores reviews, docs and community work.
- **Hacker News** matches stories whose URL points at the repo (including its wiki) plus a count of text mentions; it does not read the discussions.
- Statuses are heuristics. Use the numbers to start a conversation.

## Roadmap

Not built yet:

- Scheduled collectors in Go that snapshot repos daily, so star and traffic history builds up without relying on GitHub's stargazers list
- Elasticsearch storage with Kibana dashboards for trends across many repos
- A Next.js dashboard: paste a repo URL, get a shareable page
- Adopter Radar: find public repos and companies that depend on a library
- Content gap finder: mine questions across sources and rank what to write next
- Reddit and Stack Overflow signals
- Per-project threshold profiles (hobby, team-backed, foundation)

## License

MIT, Vedant Khairnar
