/**
 * Corpora the MCP server answers from: a folder on this machine (the repo an
 * agent is working in) or a GitHub repository pinned to one commit. Chunked
 * with the same chunker the web app uses, held in memory for the session.
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { extname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { chunkDocument } from "../../web/src/lib/rag/chunking";
import type { SearchRow } from "../../web/src/lib/rag/retrieve-core";
import { currentDocs } from "../../web/src/lib/doc-versions";
import { someOf, wholeTree, type Listing } from "../../web/src/lib/repo-tree";
import type { ChunkKind } from "../../web/src/lib/rag/types";

export interface Corpus {
  id: string;
  label: string;
  /** Where it came from, pinned: an absolute path, or owner/repo@sha. */
  origin: string;
  rows: SearchRow[];
  files: number;
  /** What was left out of the index and why, or null when everything was read. */
  unread: string | null;
  indexedAt: string;
}

const PROSE = new Set([".md", ".mdx", ".markdown", ".txt", ".rst", ".adoc"]);
const CODE: Record<string, string> = {
  ".ts": "typescript", ".tsx": "tsx", ".js": "javascript", ".jsx": "javascript", ".mjs": "javascript", ".cjs": "javascript",
  ".py": "python", ".go": "go", ".rs": "rust", ".java": "java", ".rb": "ruby", ".kt": "kotlin", ".swift": "swift", ".c": "c", ".h": "c", ".cpp": "cpp", ".cs": "csharp",
};
const SKIP_DIRS = new Set(["node_modules", ".git", "dist", "build", ".next", "out", "coverage", "vendor", "target", ".venv", "venv", "__pycache__", ".turbo", ".cache"]);
export const LIMITS = { files: 4000, bytesPerFile: 400_000, totalBytes: 40_000_000 };

const hash = (s: string) => createHash("sha256").update(s).digest("hex");

/**
 * The one tree this server may read. INTELLIRAG_MCP_ROOT when set, otherwise
 * the working directory the client started it in. A second root is an operator
 * choice made here, in the environment, never a path a tool call supplies.
 */
export function mcpRoot(env: NodeJS.ProcessEnv = process.env): string {
  const configured = env.INTELLIRAG_MCP_ROOT?.trim();
  const candidate = configured ? resolve(configured) : process.cwd();
  try {
    return realpathSync(candidate);
  } catch {
    throw new Error(`INTELLIRAG_MCP_ROOT "${configured ?? candidate}" is not a directory this server can read.`);
  }
}

/**
 * The real path of `candidate` when it sits inside `root`, otherwise null.
 * Symlinks are resolved first, so a link inside the tree that points out of it
 * is caught here rather than walked.
 */
export function insideRoot(candidate: string, root: string): string | null {
  let real: string;
  try {
    real = realpathSync(resolve(root, candidate));
  } catch {
    return null;
  }
  const rel = relative(root, real);
  if (rel === "") return real;
  return rel.startsWith("..") || isAbsolute(rel) ? null : real;
}

export function kindOf(path: string): { kind: ChunkKind; language: string | null } | null {
  const ext = extname(path).toLowerCase();
  if (PROSE.has(ext)) return { kind: "prose", language: null };
  const language = CODE[ext];
  return language ? { kind: "code", language } : null;
}

export function rowsFor(corpusId: string, files: Array<{ path: string; text: string }>): SearchRow[] {
  const rows: SearchRow[] = [];
  for (const f of files) {
    const k = kindOf(f.path);
    if (!k) continue;
    for (const c of chunkDocument(f.text, { filepath: f.path, kind: k.kind, language: k.language })) {
      rows.push({
        title: f.path, slug: f.path, indexedAt: null, corpusId,
        chunk: {
          id: `${f.path}#${c.ordinal}`, document_id: f.path, ordinal: c.ordinal, text: c.text, token_count: c.tokenCount,
          heading: c.heading, embedding: null, embedding_model: null, content_hash: hash(c.text), created_at: "",
          filepath: c.filepath, language: c.language, symbol: c.symbol, chunk_kind: c.chunkKind, corpus_id: corpusId,
        },
      } as SearchRow);
    }
  }
  return rows;
}

const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
/**
 * The files an index leaves out, in words. Search that covered part of a
 * source must not say "not found" as if it had covered all of it.
 */
export function unreadNote(left: { over?: number; big?: number; failed?: number; stopped?: string; unlisted?: string[]; older?: string[] }): string | null {
  const parts = [
    left.over ? `${many(left.over, "file")} past the size of one index` : "",
    left.big ? `${many(left.big, "file")} over ${LIMITS.bytesPerFile / 1000} KB` : "",
    left.failed ? `${many(left.failed, "file")} that didn't load` : "",
    left.stopped ?? "",
    left.unlisted?.length ? `files in ${someOf(left.unlisted, 5)}, which GitHub didn't list in full because the repository is so large` : "",
    left.older?.length ? `docs for older versions (${someOf(left.older, 5)}), so they can't answer for the current one` : "",
  ].filter(Boolean);
  return parts.length ? `Not read: ${parts.join("; ")}.` : null;
}

/** READMEs first, then docs before code, then what is nearest the top. */
export function readFirst(paths: string[]): string[] {
  const rank = (p: string) => (/^readme(?:\.|$)/i.test(p) ? 0 : /^(?:\.github\/|docs?\/)?contributing(?:\.|$)/i.test(p) ? 1 : kindOf(p)?.kind === "prose" ? 2 : 3);
  return [...paths].sort((a, b) => rank(a) - rank(b) || a.split("/").length - b.split("/").length || (a < b ? -1 : a > b ? 1 : 0));
}

const folderOf = (p: string) => p.slice(0, p.lastIndexOf("/") + 1);
/**
 * Which files to read when there are more than one index holds: a turn for each
 * folder, so a few hand-written files aren't lost behind thousands that a
 * generator wrote into the folder before them.
 */
export function fairShare(paths: string[], limit: number): string[] {
  if (paths.length <= limit) return paths;
  const seen = new Map<string, number>();
  const turn = new Map(paths.map((p) => { const n = seen.get(folderOf(p)) ?? 0; seen.set(folderOf(p), n + 1); return [p, n]; }));
  const kept = new Set([...paths].sort((a, b) => turn.get(a)! - turn.get(b)!).slice(0, limit));
  return paths.filter((p) => kept.has(p));
}
/** The folders most of the unread files are in, largest first. */
export function mostlyIn(unread: string[]): string {
  const count = new Map<string, number>();
  for (const p of unread) count.set(folderOf(p) || "the top folder", (count.get(folderOf(p) || "the top folder") ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([folder]) => folder.replace(/\/$/, "")).join(", ");
}

/** Walk a folder for docs and source files, skipping build output and dependencies. */
export function readFolder(root: string, include: "docs" | "all" = "all", left: Parameters<typeof unreadNote>[0] = {}): Array<{ path: string; text: string }> {
  const tree = realpathSync(root), found = new Map<string, string>();
  const walk = (dir: string) => {
    let names: string[];
    try { names = readdirSync(dir).sort(); } catch { return; }
    for (const name of names) {
      if (name.startsWith(".") && name !== ".github") continue;
      // Resolved through symlinks and confined to the tree: a link out of it is
      // skipped rather than followed.
      const full = insideRoot(join(dir, name), tree);
      if (!full) continue;
      let st;
      try { st = statSync(full); } catch { continue; }
      if (st.isDirectory()) { if (!SKIP_DIRS.has(name)) walk(full); continue; }
      const k = kindOf(name);
      if (!k || (include === "docs" && k.kind !== "prose")) continue;
      if (st.size > LIMITS.bytesPerFile) { left.big = (left.big ?? 0) + 1; continue; }
      found.set(relative(tree, full).split(sep).join("/"), full);
    }
  };
  walk(root);
  const all = [...found.keys()], wanted = fairShare(all, LIMITS.files);
  const out: Array<{ path: string; text: string }> = [];
  let total = 0, at = 0;
  for (; at < wanted.length && total < LIMITS.totalBytes; at++) {
    const text = readFileSync(found.get(wanted[at]!)!, "utf8");
    if (text.includes("\u0000")) continue;
    total += text.length;
    out.push({ path: wanted[at]!, text });
  }
  const read = new Set(wanted.slice(0, at)), unread = all.filter((p) => !read.has(p));
  if (unread.length) left.stopped = `${many(unread.length, "file")} past the size of one index, mostly in ${mostlyIn(unread)}`;
  return out;
}

export function folderCorpus(path: string, include: "docs" | "all" = "all"): Corpus {
  const root = mcpRoot();
  const dir = insideRoot(path, root);
  if (!dir) {
    throw new Error(
      `index_folder reads only inside ${root}. "${path}" resolves outside it. Set INTELLIRAG_MCP_ROOT to the tree this server should read.`,
    );
  }
  const left = {}, files = readFolder(dir, include, left);
  const id = `local:${hash(dir).slice(0, 10)}`;
  return { id, label: dir.split(/[\\/]/).filter(Boolean).at(-1) ?? dir, origin: dir, rows: rowsFor(id, files), files: files.length, unread: unreadNote(left), indexedAt: new Date().toISOString() };
}

const GH = "https://api.github.com";

/**
 * A GitHub repository's docs (and, with include "all", its source), pinned to
 * the commit `ref` resolves to now, so every answer names exactly what it read.
 */
export async function githubCorpus(repo: string, opts: { ref?: string; include?: "docs" | "all"; token?: string } = {}): Promise<Corpus> {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error(`Expected owner/repo, got "${repo}"`);
  const headers: Record<string, string> = { Accept: "application/vnd.github+json", "User-Agent": "intellirag-mcp" };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  // The list of a very large repository can take over twenty seconds to arrive.
  const get = async (url: string) => {
    const r = await fetch(url, { headers, signal: AbortSignal.timeout(60_000) });
    if (!r.ok) throw new Error(`GitHub ${r.status} for ${url.replace(GH, "")}${r.status === 403 || r.status === 429 ? " (rate limited or blocked: set GITHUB_TOKEN)" : ""}`);
    return r.json() as Promise<any>;
  };
  const sha: string = (await get(`${GH}/repos/${repo}/commits/${encodeURIComponent(opts.ref ?? "HEAD")}`)).sha;
  const list = (ref: string, deep: boolean): Promise<Listing> => get(`${GH}/repos/${repo}/git/trees/${ref === "HEAD" ? sha : ref}${deep ? "?recursive=1" : ""}`);
  const tree = await wholeTree(await list(sha, true), repo, (ref, deep) => list(ref, deep).catch(() => null));
  const include = opts.include ?? "docs";
  const kept = tree.tree.filter((n) => {
    if (n.type !== "blob" || n.path.split("/").some((p) => SKIP_DIRS.has(p))) return false;
    const k = kindOf(n.path);
    return !!k && (include === "all" || k.kind === "prose");
  });
  const small = kept.filter((n) => (n.size ?? 0) <= LIMITS.bytesPerFile).map((n) => n.path), prose = (p: string) => kindOf(p)?.kind === "prose";
  const { now, older } = currentDocs(small.filter(prose)), current = new Set(now);
  const fits = readFirst(small.filter((p) => !prose(p) || current.has(p)));
  const wanted = fairShare(fits, include === "all" ? 800 : 300);
  const files: Array<{ path: string; text: string }> = [];
  for (let i = 0; i < wanted.length; i += 8) {
    const batch = await Promise.all(wanted.slice(i, i + 8).map(async (path) => {
      // One slow file costs that file, not the whole index.
      try {
        const r = await fetch(`https://raw.githubusercontent.com/${repo}/${sha}/${path.split("/").map(encodeURIComponent).join("/")}`, { headers: { "User-Agent": "intellirag-mcp" }, signal: AbortSignal.timeout(20_000) });
        return r.ok ? { path, text: await r.text() } : null;
      } catch { return null; }
    }));
    for (const f of batch) if (f) files.push(f);
  }
  if (wanted.length && !files.length) throw new Error(`GitHub listed ${many(wanted.length, "file")} in ${repo} but none could be read. Try again in a minute.`);
  const unread = unreadNote({ over: fits.length - wanted.length, big: kept.length - small.length, older: older.map((o) => o.version), failed: wanted.length - files.length, unlisted: tree.missing });
  const id = `github:${repo}@${sha.slice(0, 12)}`;
  return { id, label: repo, origin: `${repo}@${sha}`, rows: rowsFor(id, files), files: files.length, unread, indexedAt: new Date().toISOString() };
}
