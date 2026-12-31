/**
 * Every file in a repository. GitHub stops listing a very large one part way
 * (Linux, TypeScript and LLVM among them) and says so only in a "truncated"
 * flag. The folders it never reached are then listed one by one, and any that
 * still aren't complete are named, so nobody is told a file doesn't exist
 * because the list ended before it.
 */
export type Entry = { path: string; type: string; size?: number; sha?: string; /** Its fingerprint, where the list came with another kind than git's. */ mark?: string };
export type Listing = { tree: Entry[]; truncated?: boolean };

/** Folders asked for one by one at most: a visitor without a token has sixty requests an hour. */
export const MOST_FOLDERS = 12;

/** The order Git keeps, in which a folder sorts as if its name ended in a slash. */
const inOrder = (e: Entry) => (e.type === "tree" ? `${e.path}/` : e.path);
/** Docs, then the folder named after the project, then the rest as listed. */
const rank = (name: string, repo: string) => (/^(?:docs?|documentation|website|site)$/i.test(name) ? 0 : repo.toLowerCase().startsWith(name.toLowerCase()) ? 1 : /^(?:third[-_]?party|vendor|external|deps|tests?|testdata|x-pack)$/i.test(name) ? 3 : 2);

/** Where a project keeps pages for people. The rest is code, and in a list this long most of it. */
const DOCS = /^(?:docs?|documentation|website|site|guides?|manual|\.github)$/i;

export async function wholeTree(first: Listing, repo: string, list: (ref: string, deep: boolean) => Promise<Listing | null>, docsOnly = false): Promise<{ tree: Entry[]; missing: string[] }> {
  if (!first.truncated) return { tree: first.tree, missing: [] };
  const root = await list("HEAD", false), last = first.tree.at(-1)?.path ?? "";
  // Without the top level there is no telling which folders were left out.
  if (!root) return { tree: first.tree, missing: ["part of it"] };
  // The folder the list ended in is only half there, so it is read again with the ones after it.
  const reached = last.includes("/") ? `${last.split("/")[0]}/` : last;
  const later = root.tree.filter((e) => inOrder(e) >= reached), folders = later.filter((e) => e.type === "tree" && e.sha);
  const asked = folders.filter((e) => !docsOnly || DOCS.test(e.path)).sort((a, b) => rank(a.path, repo.split("/")[1]!) - rank(b.path, repo.split("/")[1]!)).slice(0, MOST_FOLDERS);
  const inside = await Promise.all(asked.map((f) => list(f.sha!, true).catch(() => null)));
  const seen = new Map(first.tree.map((e) => [e.path, e]));
  for (const e of later) seen.set(e.path, e);
  asked.forEach((f, i) => inside[i]?.tree.forEach((e) => { const path = `${f.path}/${e.path}`; seen.set(path, { ...e, path }); }));
  const whole = new Set(asked.filter((_, i) => inside[i] && !inside[i]!.truncated).map((f) => f.path));
  return { tree: [...seen.values()], missing: folders.filter((f) => !whole.has(f.path)).map((f) => f.path) };
}

/** "lldb, mlir and 4 more" */
export const someOf = (names: string[], most = 3) => names.length <= most ? names.join(", ").replace(/, ([^,]*)$/, " and $1") : `${names.slice(0, most - 1).join(", ")} and ${names.length - most + 1} more`;
