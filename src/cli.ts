#!/usr/bin/env node
import { writeFileSync } from 'node:fs';
import { analyzeRepo } from './analyze.js';
import { GitHubError } from './github.js';
import { runMcpStdio } from './mcp.js';
import { renderHtml } from './report/html.js';
import { parseRepoRef } from './repoRef.js';
import { VERSION } from './version.js';

const HELP = `DevRel Pulse ${VERSION}: community and adoption health for any public GitHub repo.

Usage:
  pulse report <owner/repo> [options]   Generate a health report (HTML by default)
  pulse mcp                             Start the MCP server on stdio (tools: repo_health, repo_playbook)

Report options:
  --out <file>        HTML output path (default: pulse-<owner>-<repo>.html)
  --json              Also write JSON (next to the HTML as <out>.json). With no --out, print JSON to stdout only.
  --npm <package>     Include npm download counts for a package
  --window <days>     Look-back window in days (default 90)
  --sample <n>        Issues and PRs sampled for first-response time (default 25 with a token, 8 without)
  --star-pages <n>    Stargazer pages sampled for the star curve (default 12 with a token, 6 without)
  --no-hn             Skip Hacker News

Environment:
  GITHUB_TOKEN (or GH_TOKEN)   Optional. Raises the GitHub limit from 60 to 5,000 requests per hour.
`;

function parseArgs(argv: string[]) {
  const flags: Record<string, string | boolean> = {};
  const positional: string[] = [];
  const valueFlags = new Set(['out', 'npm', 'window', 'sample', 'star-pages']);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i] as string;
    if (a.startsWith('--')) {
      const name = a.slice(2);
      if (valueFlags.has(name)) {
        const v = argv[++i];
        if (v === undefined) throw new Error(`--${name} needs a value`);
        flags[name] = v;
      } else flags[name] = true;
    } else positional.push(a);
  }
  return { flags, positional };
}

function num(v: string | boolean | undefined, name: string): number | undefined {
  if (v === undefined || v === true) return undefined;
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) throw new Error(`--${name} must be a positive number`);
  return n;
}

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || undefined;

  if (!cmd || cmd === '--help' || cmd === '-h' || cmd === 'help') return void process.stdout.write(HELP);
  if (cmd === '--version' || cmd === '-v') return void process.stdout.write(`${VERSION}\n`);
  if (cmd === 'mcp') return runMcpStdio({ token });

  if (cmd !== 'report') throw new Error(`Unknown command "${cmd}". Run "pulse --help".`);
  const { flags, positional } = parseArgs(rest);
  if (!positional[0]) throw new Error('Missing repository. Example: pulse report juspay/hyperswitch');
  const { owner, repo } = parseRepoRef(positional[0]);

  const jsonOnly = flags.json === true && flags.out === undefined;
  const log = (s: string) => (jsonOnly ? process.stderr.write(`${s}\n`) : process.stdout.write(`${s}\n`));
  log(`Analyzing ${owner}/${repo}${token ? ' (authenticated)' : ' (unauthenticated: limited to 60 GitHub requests/hour; set GITHUB_TOKEN for a fuller report)'} ...`);

  const report = await analyzeRepo({
    owner,
    repo,
    token,
    npmPackage: typeof flags.npm === 'string' ? flags.npm : undefined,
    windowDays: num(flags.window, 'window'),
    sample: num(flags.sample, 'sample'),
    starPages: num(flags['star-pages'], 'star-pages'),
    hn: flags['no-hn'] ? false : true,
  });

  if (jsonOnly) process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  else {
    const out = typeof flags.out === 'string' ? flags.out : `pulse-${owner}-${repo}.html`;
    writeFileSync(out, renderHtml(report));
    log(`Wrote ${out}`);
    if (flags.json) {
      const jsonPath = out.replace(/\.html?$/i, '') + '.json';
      writeFileSync(jsonPath, `${JSON.stringify(report, null, 2)}\n`);
      log(`Wrote ${jsonPath}`);
    }
  }

  for (const m of report.results) log(`  [${m.status.padEnd(7)}] ${m.label}: ${m.display}`);
  for (const w of report.warnings) log(`  warning: ${w}`);
}

main().catch((e) => {
  if (e instanceof GitHubError || e instanceof Error) process.stderr.write(`Error: ${e.message}\n`);
  else process.stderr.write(`${String(e)}\n`);
  process.exit(1);
});
