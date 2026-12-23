/** Accepts "owner/repo", "github.com/owner/repo", or a full https URL (with optional .git or trailing path). */
export function parseRepoRef(input: string): { owner: string; repo: string } {
  const trimmed = input.trim();
  const m = /^(?:https?:\/\/)?(?:www\.)?(?:github\.com\/)?([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/([A-Za-z0-9._-]+?)(?:\.git)?(?:[/?#].*)?$/.exec(trimmed);
  if (!m || !m[1] || !m[2]) throw new Error(`Could not read "${input}" as a GitHub repository. Use owner/repo, for example juspay/hyperswitch.`);
  return { owner: m[1], repo: m[2] };
}
