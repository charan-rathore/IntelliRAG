/**
 * Many projects keep a full copy of their docs for every release they ever
 * made. Read together, an old page and the current one disagree, and the old
 * one is as easy to find. So a folder that is an older copy of another is left
 * out, and anything else marked old is read last.
 */
export type Older = { version: string; folder: string; pages: number };

const NUMBER = /^(?:version[-_]?v?|release[-_]?v?|v)(\d+(?:\.(?:\d+|x))*)(?:-v?\d+(?:\.(?:\d+|x))*)?$|^(\d+(?:\.(?:\d+|x))+)$|^(\d{4}-\d{2}-\d{2})$/i;
const NOW = /^(?:version[-_]?)?(?:latest|stable|current)$/i, NEXT = /^(?:version[-_]?)?(?:next|draft|unreleased|nightly|canary)$/i, OLD = /^(?:legacy|old|deprecated|archived?)$/i;

type Place = { root: string; page: string; version: string | null; order: number[]; folder: string };
/** Which copy of which page a path is: "docs/v2/a.md" is page "a" of "docs", version 2. */
function place(path: string, has: (folder: string) => boolean): Place {
  // Docusaurus keeps them beside the docs, not inside: versioned_docs/version-3.1/a.md.
  // Jest and React Native have them under website/, with the current docs at the top.
  const parts = path.replace(/^(.*\/)?(?:versioned|archived)_docs\//i, (_, before = "") => `${!has(`${before}docs/`) && has("docs/") ? "" : before}docs/`).split("/"), real = path.split("/");
  const at = parts.slice(0, -1).findIndex((s) => NUMBER.test(s) || NOW.test(s) || NEXT.test(s) || OLD.test(s));
  const bare = (p: string[]) => p.join("/").replace(/\.\w+$/, "").toLowerCase();
  if (at < 0) return { root: "", page: bare(parts), version: null, order: [Infinity], folder: "" };
  const name = parts[at]!, m = NUMBER.exec(name), digits = m && (m[1] ?? m[2] ?? m[3])!;
  const order = digits ? digits.split(/[.-]/).map((n) => (/x/i.test(n) ? Infinity : Number(n))) : NOW.test(name) ? [Infinity] : NEXT.test(name) ? [-1] : [-2];
  return { root: `${parts.slice(0, at).join("/")}/`.toLowerCase(), page: bare(parts.slice(at + 1)), version: digits ?? name, order, folder: real.slice(0, real.length - parts.length + at + 1).join("/") };
}
const newer = (a: number[], b: number[]) => { for (let i = 0; i < Math.max(a.length, b.length); i++) { const d = (b[i] ?? 0) - (a[i] ?? 0); if (d) return Number.isNaN(d) ? 0 : d; } return 0; };

export function currentDocs(paths: string[]): { now: string[]; last: Set<string>; older: Older[] } {
  const has = (folder: string) => (known[folder] ??= paths.some((p) => p.startsWith(folder))), known: Record<string, boolean> = Object.create(null);
  const at = new Map(paths.map((p) => [p, place(p, has)])), roots = new Map<string, Map<string, string[]>>();
  for (const [path, p] of at) if (p.version !== null) { const r = roots.get(p.root) ?? new Map<string, string[]>(); roots.set(p.root, r); r.set(p.folder, [...(r.get(p.folder) ?? []), path]); }
  const gone = new Set<string>(), last = new Set<string>(), older: Older[] = [];
  for (const [root, folders] of roots) {
    // The pages with no version in their path are the current ones, when the same pages exist there.
    const seen = new Set<string>();
    for (const p of at.values()) if (p.version === null && p.page.startsWith(root === "/" ? "" : root)) seen.add(root === "/" ? p.page : p.page.slice(root.length));
    const sorted = [...folders].sort((a, b) => newer(at.get(a[1][0]!)!.order, at.get(b[1][0]!)!.order));
    sorted.forEach(([folder, files], i) => {
      const p = at.get(files[0]!)!, same = files.filter((f) => seen.has(at.get(f)!.page)).length;
      // An API's v1 and v2 can both be in use, with a page or two each. A copy of the docs shares most of its pages.
      if (same >= 3 && same * 2 >= files.length) { files.forEach((f) => gone.add(f)); older.push({ version: p.version!, folder, pages: files.length }); }
      else if (i > 0 || same || p.order[0]! < 0 || /(?:^|\/)(?:versioned|archived)_docs\//i.test(folder) && has("docs/")) files.forEach((f) => last.add(f));
      for (const f of files) seen.add(at.get(f)!.page);
    });
  }
  return { now: paths.filter((p) => !gone.has(p)), last, older };
}

/** Words a version of this project can follow. After any other, it's that thing's version: "Python 3.10", "TLS 1.2". */
const LEADS = /^(?:in|for|on|of|from|to|and|or|vs|than|with|install|use|using|run|running|upgrade|upgrading|update|migrate|migrating|downgrade|does|did|do|is|was|has|docs?|documentation|at|under|before|after|since|until|the|old|older|version|release|about)$/i;
const AMOUNT = /^\s*(?:[kmgt]i?b|ms|s|secs?|seconds?|mins?|minutes?|hours?|days?|weeks?|years?|x|times|cpus?|cores?|%)(?![\w-])/i;
/** The older version a question names, when its docs are among those left out. */
export function olderAsked(older: Older[], question: string, repo = ""): Older | null {
  const named = [...question.matchAll(/\b(?:v|version |release )(\d+(?:\.\d+)*)|\b(\d+\.\d+(?:\.\d+)*)/gi)].filter((m) => {
    const before = /([\p{L}][\w+#-]*)[\s,(]*$/u.exec(question.slice(0, m.index))?.[1];
    return !AMOUNT.test(question.slice(m.index + m[0].length)) && (!before || LEADS.test(before) || repo.toLowerCase().split(/[/_.-]/).includes(before.toLowerCase()));
  }).map((m) => (m[1] ?? m[2])!);
  return older.find((o) => named.some((n) => { const v = o.version.replace(/\.x$/i, ""); return n === v || n.startsWith(`${v}.`); })) ?? null;
}
