/**
 * Any public repo in the hero's box. Its README comes straight from GitHub to
 * the visitor's browser and is searched there; the server isn't involved.
 */
export const PINNED: Record<string, string> = { "sindresorhus/p-queue": "p-queue", "redis/node-redis": "node-redis" };
/** The commit a pinned README was copied at, where it's known. */
export const PINNED_AT: Record<string, string> = { "sindresorhus/p-queue": "180ab9e25cd10b6f548767d7176076b50d25e188" };

/** "https://github.com/vitejs/vite/issues", "github.com/vitejs/vite" or "vitejs/vite" → "vitejs/vite". */
export function repoFrom(text: string): string | null {
  const t = text.trim().replace(/^(?:git\+)?(?:(?:https?|ssh|git):\/\/)?(?:git@)?(?:www\.)?github\.com[/:]/i, "").replace(/^\/+|[?#].*$/g, "");
  const m = /^([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/([A-Za-z0-9._-]{1,100})(?:\/|$)/.exec(t);
  const name = m?.[2]!.replace(/\.git$/, "");
  return m && name && !/^\.+$/.test(name) ? `${m[1]}/${name}` : null;
}

const got = new Map<string, { file: string; text: string }>();
export async function readmeOf(repo: string): Promise<{ file: string; text: string } | null> {
  const kept = got.get(repo.toLowerCase());
  if (kept) return kept;
  const pinned = PINNED[repo.toLowerCase()];
  for (const file of pinned ? ["readme.md"] : ["README.md", "readme.md", "Readme.md", "README.rst", "README"]) {
    const r = await fetch(pinned ? `/sources/${pinned}.md` : `https://raw.githubusercontent.com/${repo}/HEAD/${file}`);
    if (!r.ok) continue;
    const doc = { file, text: (await r.text()).replace(/\r\n?/g, "\n") };
    got.set(repo.toLowerCase(), doc);
    return doc;
  }
  return null;
}
