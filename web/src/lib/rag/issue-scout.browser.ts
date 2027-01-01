/**
 * Issue Scout in the visitor's own browser, for when the site has used up
 * GitHub's hourly allowance. GitHub counts by address, and the visitor has an
 * allowance of their own. Only "which file" still asks our server, which reads
 * the project's archive, and that doesn't count.
 */
import { GithubApiError, githubApi } from "./github";
import { scoutRepository, type ScoutResult, type Shelf } from "./issue-scout-run";

const shelf: Shelf = new Map();

export async function scoutHere(input: { repo: string; user?: string; likes?: string; first?: boolean; limit?: number }): Promise<ScoutResult> {
  try {
    return await scoutRepository(input, {
      shelf,
      last: true,
      fromCode: async (owner, repo, branch, asks) => {
        const res = await fetch("/api/issues", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ repo: `${owner}/${repo}`, branch, asks: asks.map((a) => ({ ...a, body: a.body?.slice(0, 30_000) ?? null })) }), signal: AbortSignal.timeout(25_000) }).catch(() => null);
        return res?.ok ? ((await res.json()) as { leads: Awaited<ReturnType<Parameters<typeof scoutRepository>[1]["fromCode"]>> }).leads : null;
      },
    });
  } catch (e) {
    if (e instanceof GithubApiError) throw new Error(e.status === 404 ? "That repository doesn't exist or isn't public." : e.status === 504 ? "GitHub took too long to answer. Try again in a minute." : "GitHub is limiting requests from your network too. It resets within the hour.");
    throw e;
  }
}

/** Projects by that name, for someone who typed "react". */
export async function projectsNamed(name: string): Promise<Array<{ repo: string; about: string; stars: number }>> {
  const q = name.trim().replace(/[^\w .-]/g, "").slice(0, 60);
  if (!q) return [];
  const found = await githubApi<{ items: Array<{ full_name: string; description: string | null; stargazers_count: number }> }>(`/search/repositories?q=${encodeURIComponent(`${q} in:name archived:false`)}&sort=stars&per_page=5`).catch(() => null);
  return (found?.items ?? []).map((r) => ({ repo: r.full_name, about: r.description ?? "", stars: r.stargazers_count }));
}
