import type { MetricKey } from '../types.js';

export interface Play {
  id: MetricKey;
  title: string;
  why: string;
  steps: string[];
  effort: 'hours' | 'days' | 'weeks';
  caveat: string;
}

/** Practical DevRel plays, one per metric. Written to be started this week, not admired. */
export const plays: Record<MetricKey, Play> = {
  issue_first_response: {
    id: 'issue_first_response',
    title: 'Set a first-response SLA for issues',
    why: 'The first reply decides whether a newcomer files a second issue or leaves. Speed matters more than a complete answer.',
    steps: [
      'Pick a target you can really hit (for example "a human replies within 2 working days") and write it in CONTRIBUTING.md.',
      'Rotate a weekly triage owner so one maintainer is not the bottleneck; put it in the team calendar.',
      'Add issue forms (bug/feature/question) so reports arrive with version, steps, and logs and need fewer back-and-forths.',
      'Send questions to GitHub Discussions or Discord with a canned reply so issues stay for real defects.',
      'Re-run this report in a month and compare the median.',
    ],
    effort: 'days',
    caveat: 'Measured on a sample of recent issues; a handful of very old threads reopened by a reply do not count.',
  },
  pr_first_response: {
    id: 'pr_first_response',
    title: 'Make the first PR review fast and kind',
    why: 'A contributor who waits a week for any reaction rarely sends a second PR.',
    steps: [
      'Auto-assign reviewers with CODEOWNERS or a round-robin so every PR has a named person.',
      'Reply within the SLA even if it is only "thanks, we will review on Thursday".',
      'Use a PR template with a checklist (tests, docs, linked issue) so reviewers skip the boilerplate.',
      'Label first-time contributor PRs and review those first; they are your cheapest growth lever.',
      'Run CI on first PRs automatically (or approve workflow runs the same day).',
    ],
    effort: 'days',
    caveat: 'Counts reviews and comments by anyone other than the author, bots excluded.',
  },
  pr_merge_time: {
    id: 'pr_merge_time',
    title: 'Shorten the path from PR to merge',
    why: 'Long review cycles drain contributor motivation and let PRs rot into merge conflicts.',
    steps: [
      'Look at the five oldest open PRs: decide merge, request changes, or close with thanks. Do not leave them in limbo.',
      'Write down what "ready to merge" means (tests, docs, one approval) so reviewers stop improvising.',
      'Keep PRs small: ask for splits above a size you choose, and say so in the template.',
      'Let maintainers push small fixes to contributor branches instead of another review round.',
      'Add a stale-PR bot that nudges instead of closing silently.',
    ],
    effort: 'weeks',
    caveat: 'Median merge time only covers PRs that were merged; very slow or abandoned PRs show up in the merge rate instead.',
  },
  issue_close_rate: {
    id: 'issue_close_rate',
    title: 'Triage the backlog and close the loop',
    why: 'A visible pile of unanswered issues tells newcomers the project is not looked after.',
    steps: [
      'Hold a one-hour triage session: label, close duplicates, ask for repro, and tag a few "good first issue" items.',
      'Close issues that need info with a clear message and a way to reopen.',
      'Publish a short public roadmap so "not planned" is an answer, not silence.',
      'Convert recurring questions into docs pages, then link them in replies.',
    ],
    effort: 'days',
    caveat: 'Recently opened issues are naturally still open; this uses a 90-day window, so very young repos may look worse than they are.',
  },
  new_contributors: {
    id: 'new_contributors',
    title: 'Build a first-contribution on-ramp',
    why: 'Stars are attention; contributors are a community. The on-ramp is where one turns into the other.',
    steps: [
      'Keep 10 well-described "good first issue" items open at all times, each with files to touch and how to test.',
      'Make setup a single command (devcontainer or script) and test it from a clean machine every release.',
      'Thank first-time contributors by name in release notes and social posts.',
      'Run a small contribution sprint or "first PR" office hour once a month.',
      'Track how many first-time contributors send a second PR; that is the number to grow.',
    ],
    effort: 'weeks',
    caveat: 'Based on GitHub\'s own first-time labels on PRs opened in the window; contributors who only file issues are not counted.',
  },
  release_cadence: {
    id: 'release_cadence',
    title: 'Ship on a predictable rhythm',
    why: 'Regular releases are the easiest "this project is alive" signal and give you something to announce.',
    steps: [
      'Pick a cadence (monthly or six-weekly) and publish it; small and boring beats big and rare.',
      'Automate release notes from merged PR titles and curate the top three highlights by hand.',
      'Turn every release into content: a short changelog post, a clip, and a thread.',
      'If the repo is intentionally stable, say so in the README so quiet is not mistaken for dead.',
    ],
    effort: 'weeks',
    caveat: 'Only counts GitHub Releases. Projects that publish tags without Releases will look inactive.',
  },
  bus_factor: {
    id: 'bus_factor',
    title: 'Spread knowledge beyond one or two maintainers',
    why: 'If most commits come from very few people, one job change can stall the project, and companies evaluating it notice.',
    steps: [
      'Pair each core maintainer with a second reviewer for the areas only they know.',
      'Write architecture notes and a "how releases are made" runbook.',
      'Invite the best repeat contributors to become reviewers, then maintainers, and give them a clear path.',
      'Rotate release duty so the process lives in documents, not in one person\'s head.',
    ],
    effort: 'weeks',
    caveat: 'Based on all-time commit counts of the top contributors listed by GitHub (capped), not on current activity, and not on who reviews or does non-code work.',
  },
  star_growth: {
    id: 'star_growth',
    title: 'Create a launch moment, then convert the attention',
    why: 'Star growth is a reach signal. Spikes come from moments (launches, talks, articles); the work is making sure visitors succeed in the first hour.',
    steps: [
      'Get the repo ready before any launch: one-line pitch, a runnable quickstart, a demo GIF, and a clear first issue list.',
      'Plan one story-led launch per quarter (Hacker News "Show HN", Product Hunt, a technical post) and be in the comments for the first day.',
      'Write the post-launch week in advance: tutorial, video, and a thank-you to new contributors.',
      'Track stars next to adoption (package downloads, issues from new users), not on their own.',
    ],
    effort: 'weeks',
    caveat: 'Growth is estimated from sampled stargazer pages, so short spikes can be smoothed out; stars can also be bought or botted, so use them only alongside other signals.',
  },
};
