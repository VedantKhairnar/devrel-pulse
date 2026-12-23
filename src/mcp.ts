import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { analyzeRepo, type Report } from './analyze.js';
import { allPlays, getPlay, metricKeys } from './playbook/index.js';
import { parseRepoRef } from './repoRef.js';
import { VERSION } from './version.js';

export interface McpDeps {
  fetchFn?: typeof fetch;
  token?: string;
  now?: () => Date;
}

function text(value: unknown, isError = false) {
  return { content: [{ type: 'text' as const, text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }], ...(isError ? { isError: true } : {}) };
}

/** Compact, agent-friendly view of a report (the full report stays in the CLI's JSON output). */
export function summarize(r: Report) {
  return {
    repo: { fullName: r.repo.fullName, url: r.repo.url, stars: r.repo.stars, forks: r.repo.forks, openIssues: r.repo.openIssues, createdAt: r.repo.createdAt },
    generatedAt: r.generatedAt,
    windowDays: r.windowDays,
    metrics: r.results.map((m) => ({ key: m.key, label: m.label, value: m.value, unit: m.unit, display: m.display, status: m.status, detail: m.detail })),
    needsAttention: r.recommendedPlays.map((p) => p.id),
    hackerNews: r.hn ? { submissions: r.hn.submissions.slice(0, 5), mentionCount: r.hn.mentionCount } : null,
    npm: r.npm ? { package: r.npm.package, lastWeek: r.npm.lastWeek, lastMonth: r.npm.lastMonth } : null,
    limits: r.limits,
    warnings: r.warnings,
  };
}

export function createPulseServer(deps: McpDeps = {}): McpServer {
  const server = new McpServer({ name: 'devrel-pulse', version: VERSION });
  const run = (repo: string, npm?: string) => {
    const { owner, repo: name } = parseRepoRef(repo);
    return analyzeRepo({ owner, repo: name, token: deps.token, fetchFn: deps.fetchFn, now: deps.now?.(), npmPackage: npm });
  };

  server.registerTool(
    'repo_health',
    {
      title: 'Repository community health',
      description:
        'Community and adoption health of a public GitHub repo: first-response time, PR merge time, issue close rate, new contributors, release cadence, bus factor, and star growth, each with a good/watch/problem status. Uses public data only.',
      inputSchema: {
        repo: z.string().describe('Repository as owner/repo or a GitHub URL, e.g. juspay/hyperswitch'),
        npm: z.string().optional().describe('Optional npm package name to include download counts'),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ repo, npm }) => {
      try {
        return text(summarize(await run(repo, npm)));
      } catch (e) {
        return text(`repo_health failed: ${(e as Error).message}`, true);
      }
    },
  );

  server.registerTool(
    'repo_playbook',
    {
      title: 'DevRel playbook',
      description:
        'DevRel plays that go with each health metric. Give a repo to get the plays for its metrics rated watch or problem; give a metric key for one play; give nothing to list them all.',
      inputSchema: {
        repo: z.string().optional().describe('owner/repo or GitHub URL: return plays for this repo\'s weak metrics'),
        metric: z.enum(metricKeys as [string, ...string[]]).optional().describe('Return only the play for this metric key'),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ repo, metric }) => {
      try {
        if (metric) {
          const play = getPlay(metric);
          return play ? text(play) : text(`Unknown metric "${metric}". Valid keys: ${metricKeys.join(', ')}`, true);
        }
        if (repo) {
          const report = await run(repo);
          return text({ repo: report.repo.fullName, plays: report.recommendedPlays, note: report.recommendedPlays.length ? undefined : 'No metric is rated watch or problem.', warnings: report.warnings });
        }
        return text(allPlays());
      } catch (e) {
        return text(`repo_playbook failed: ${(e as Error).message}`, true);
      }
    },
  );

  return server;
}

export async function runMcpStdio(deps: McpDeps = {}): Promise<void> {
  const server = createPulseServer(deps);
  await server.connect(new StdioServerTransport());
}
