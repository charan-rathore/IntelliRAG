/**
 * Any public repo in the hero's box. Its README comes straight from GitHub to
 * the visitor's browser and is searched there; the server isn't involved.
 */
export const PINNED: Record<string, string> = { "sindresorhus/p-queue": "p-queue", "redis/node-redis": "node-redis" };
/** The commit a pinned README was copied at, where it's known. */
export const PINNED_AT: Record<string, string> = { "sindresorhus/p-queue": "180ab9e25cd10b6f548767d7176076b50d25e188" };

/** Pages of GitHub itself that look like owner/name. */
const NOT_OWNERS = /^(?:orgs|topics|features|settings|marketplace|sponsors|collections|trending|explore|notifications|search|login|join|about|pricing|apps|users|enterprise|customer-stories|security|readme|new|codespaces|issues|pulls|stars)$/i;

/**
 * The repo someone means, however they pasted it: "vitejs/vite", an issue's
 * address, a clone command, a Markdown link, or a sentence with a link in it.
 */
export function repoFrom(text: string): string | null {
  const t = text.replace(/[\u200b-\u200d\ufeff]/g, "").trim();
  const link = /(?:\b(?:www|m)\.)?\b(?:github\.(?:com|dev)[/:]|raw\.githubusercontent\.com\/|api\.github\.com\/repos\/)([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+)/i.exec(t);
  // Without a link, only a bare owner/name counts: "and/or" in a sentence isn't a repo.
  const m = link ?? /^(?:gh repo clone\s+)?["'`<(]?\/?([A-Za-z0-9-]+)\s?\/\s?([A-Za-z0-9._-]+)(?:[/?#][^\s]*)?["'`>)]?[,;:!?]*$/.exec(t);
  if (!m) return null;
  const owner = m[1]!, name = m[2]!.replace(/\.git$/i, "").replace(/\.+$/, "");
  return name && name.length <= 100 && /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(owner) && !NOT_OWNERS.test(owner) ? `${owner}/${name}` : null;
}

const got = new Map<string, { file: string; text: string }>();
export async function readmeOf(repo: string): Promise<{ file: string; text: string } | null> {
  const kept = got.get(repo.toLowerCase());
  if (kept) return kept;
  const pinned = PINNED[repo.toLowerCase()];
  const at = (file: string) => fetch(pinned ? `/sources/${pinned}.md` : `https://raw.githubusercontent.com/${repo}/HEAD/${file}`, { signal: AbortSignal.timeout(20_000) });
  // Nearly everybody's is README.md. For the rest, one after the other took six seconds on Linux, so they're asked for together.
  let r = await at(pinned ? "readme.md" : "README.md"), file = pinned ? "readme.md" : "README.md";
  const rest = r.ok || pinned ? [] : ["readme.md", "Readme.md", "README.rst", "README", "README.adoc", "README.txt"], others = await Promise.all(rest.map((f) => at(f).catch(() => null))), i = others.findIndex((x) => x?.ok);
  if (i >= 0) { r = others[i]!; file = rest[i]!; }
  if (r.ok) {
    const doc = { file, text: (await r.text()).replace(/\r\n?/g, "\n") };
    got.set(repo.toLowerCase(), doc);
    return doc;
  }
  return null;
}
