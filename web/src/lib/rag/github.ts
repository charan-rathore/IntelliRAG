export type GithubTarget =
  | { kind: "issue"; owner: string; repo: string; number: number }
  | { kind: "pull"; owner: string; repo: string; number: number }
  | { kind: "blob"; owner: string; repo: string; ref: string; path: string }
  | { kind: "tree"; owner: string; repo: string; ref: string | null; path: string }
  | { kind: "repo"; owner: string; repo: string; ref: string | null };

function decodeUrlSegment(value: string): string {
  if (!value.includes("%")) return value;
  try { return decodeURIComponent(value); } catch { return value; }
}

const SKIP_DIR = new Set([
  "node_modules",
  "dist",
  "build",
  ".git",
  "vendor",
  "coverage",
  ".next",
  ".output",
  ".nitro",
  ".vercel",
  "__pycache__",
  ".venv",
  "venv",
  "target",
  "bin",
  "obj",
  "generated",
  ".turbo",
  "public",
]);

const TEXT_EXT = new Set([
  "md",
  "mdx",
  "txt",
  "rst",
  "ts",
  "tsx",
  "js",
  "jsx",
  "mjs",
  "cjs",
  "py",
  "go",
  "rs",
  "java",
  "kt",
  "rb",
  "php",
  "sql",
  "yaml",
  "yml",
  "json",
  "toml",
  "sh",
  "bash",
  "css",
  "html",
  "c",
  "h",
  "cpp",
  "cc",
  "hpp",
]);

const SKIP_FILE = new Set([
  "package-lock.json",
  "yarn.lock",
  "pnpm-lock.yaml",
  "cargo.lock",
  "go.sum",
  "poetry.lock",
]);

export const GITHUB_MAX_FILES = 48;
export const GITHUB_MAX_FILE_BYTES = 120_000;
export const GITHUB_MAX_TOTAL_BYTES = 1_600_000;

export function parseGithubUrl(url: string): GithubTarget | null {
  const u = url.trim().replace(/[?#].*$/, "").replace(/\/$/, "");
  const m = u.match(/^https?:\/\/github\.com\/([^/]+)\/([^/]+)(?:\/(.*))?$/i);
  if (!m) return null;
  const owner = m[1]!;
  const repo = m[2]!.replace(/\.git$/i, "");
  const rest = m[3] ?? "";
  if (!rest) return { kind: "repo", owner, repo, ref: null };
  const issue = rest.match(/^issues\/(\d+)$/);
  if (issue) return { kind: "issue", owner, repo, number: Number(issue[1]) };
  const pull = rest.match(/^pull\/(\d+)$/);
  if (pull) return { kind: "pull", owner, repo, number: Number(pull[1]) };
  const blob = rest.match(/^blob\/([^/]+)\/(.+)$/);
  if (blob) return { kind: "blob", owner, repo, ref: decodeUrlSegment(blob[1]!), path: blob[2]!.split("/").map(decodeUrlSegment).join("/") };
  const tree = rest.match(/^tree\/([^/]+)(?:\/(.*))?$/);
  if (tree) return { kind: "tree", owner, repo, ref: decodeUrlSegment(tree[1]!), path: (tree[2] ?? "").split("/").map(decodeUrlSegment).join("/") };
  throw new Error("Unsupported GitHub URL. Use a repository, file, tree, issue, or pull request URL.");
}

function githubFilePath(path: string) {
  // Tree paths contain decoded names, including characters with URL syntax.
  return path.split("/").map(encodeURIComponent).join("/");
}

export function githubRawUrl(owner: string, repo: string, ref: string, path: string) {
  return `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${encodeURIComponent(ref)}/${githubFilePath(path)}`;
}

export function githubBlobUrl(owner: string, repo: string, sha: string, path: string) {
  return `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/blob/${sha}/${githubFilePath(path)}`;
}

export function languageFromPath(path: string): string | null {
  const ext = path.split(".").pop()?.toLowerCase();
  if (!ext) return null;
  const map: Record<string, string> = {
    ts: "typescript",
    tsx: "tsx",
    js: "javascript",
    jsx: "jsx",
    mjs: "javascript",
    py: "python",
    go: "go",
    rs: "rust",
    java: "java",
    md: "markdown",
    mdx: "markdown",
    json: "json",
    sql: "sql",
    yml: "yaml",
    yaml: "yaml",
    sh: "shell",
    bash: "shell",
  };
  return map[ext] ?? ext;
}

export function isCodePath(path: string): boolean {
  const lang = languageFromPath(path);
  return Boolean(lang && lang !== "markdown" && lang !== "text" && lang !== "txt");
}

export function shouldIngestGithubPath(path: string): boolean {
  const parts = path.split("/");
  const file = parts[parts.length - 1] ?? "";
  if (SKIP_FILE.has(file.toLowerCase())) return false;
  if (file.startsWith(".")) return false;
  if (file.endsWith(".min.js") || file.endsWith(".map")) return false;
  // Versioned SQL upgrade scripts crowd out real source if we cap file count.
  if (/--\d+\.\d+.*\.sql$/i.test(file)) return false;
  for (const p of parts.slice(0, -1)) {
    if (SKIP_DIR.has(p)) return false;
  }
  const ext = file.split(".").pop()?.toLowerCase() ?? "";
  return TEXT_EXT.has(ext);
}

function ingestPriority(path: string): number {
  const p = path.toLowerCase();
  if (p.startsWith("src/") && /\.(c|h|cc|cpp|hpp|ts|tsx|js|py|go|rs)$/.test(p)) return 0;
  if (/\.(c|h|cc|cpp|hpp)$/.test(p)) return 1;
  if (/\.(ts|tsx|js|py|go|rs|java)$/.test(p)) return 2;
  if (p.endsWith("readme.md") || p.endsWith("makefile") || p.endsWith("meson.build")) return 3;
  if (p.startsWith(".github/")) return 80;
  return 10;
}

export type GithubTreeEntry = { path: string; type: string; size?: number };

export function filterGithubTree(entries: GithubTreeEntry[], prefix = ""): GithubTreeEntry[] {
  const pre = prefix.replace(/\/$/, "");
  return entries
    .filter((e) => e.type === "blob")
    .filter((e) => (pre ? e.path === pre || e.path.startsWith(`${pre}/`) : true))
    .filter((e) => shouldIngestGithubPath(e.path))
    .filter((e) => (e.size ?? 0) <= GITHUB_MAX_FILE_BYTES)
    .map((entry) => ({ entry, priority: ingestPriority(entry.path) }))
    .sort((a, b) => a.priority - b.priority || a.entry.path.localeCompare(b.entry.path))
    .slice(0, GITHUB_MAX_FILES)
    .map(({ entry }) => entry);
}

export class GithubApiError extends Error {
  constructor(readonly status: number, path: string) {
    super(`GitHub API ${status} for ${path}`);
  }
}

/**
 * One request that never answers used to hang the whole page. A stuck
 * connection is usually fine the second time, so it gets one more try, and
 * then counts as an answer of 504 like any other.
 */
export async function githubApi<T>(path: string, token?: string, waitMs = 8_000): Promise<T> {
  const stuck = (e: unknown) => e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
  try {
    return await askGithub<T>(path, token, waitMs);
  } catch (e) {
    if (!stuck(e)) throw e;
    return askGithub<T>(path, token, waitMs).catch((again) => { throw stuck(again) ? new GithubApiError(504, path) : again; });
  }
}

/** When GitHub said to come back. Asking before then gets everybody on this address turned away for longer. */
const shut = { core: 0, search: 0 };
export const reopen = () => { shut.core = 0; shut.search = 0; };
/** GitHub turns everybody away for a minute when one address asks too much at once, so the rest wait their turn. */
const AT_ONCE = 24; let going = 0; const line: Array<() => void> = [];
async function askGithub<T>(path: string, token: string | undefined, waitMs: number): Promise<T> {
  if (going >= AT_ONCE) await new Promise<void>((go) => line.push(go)); else going++;
  // Whoever is done hands its place on, so the count only drops when nobody waits.
  try { return await askNow<T>(path, token, waitMs); } finally { const next = line.shift(); if (next) next(); else going--; }
}
/** A file's text from a public repo: "" when it isn't there, null when it couldn't be read. This address isn't counted, and takes no token, so nothing private can come through it. */
export async function fileText(owner: string, repo: string, ref: string, path: string, waitMs = 6_000): Promise<string | null> {
  try { const r = await fetch(githubRawUrl(owner, repo, ref, path), { signal: AbortSignal.timeout(waitMs) }); return r.ok ? await r.text() : r.status === 404 ? "" : null; } catch { return null; }
}

type Threaded = { body?: string; author_association?: string; created_at?: string; user?: { login: string } | null };
/** The comments of up to 25 issues in one request. It needs a token, which GitHub asks for here even for public projects. */
export async function githubThreads(owner: string, repo: string, numbers: number[], token: string, waitMs = 8_000): Promise<Array<[number, Threaded[]]>> {
  const ask = numbers.filter(Number.isSafeInteger).slice(0, 25);
  if (!ask.length) return [];
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST", signal: AbortSignal.timeout(waitMs), headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", "User-Agent": "IntelliRAG" },
    body: JSON.stringify({ query: `query($o:String!,$r:String!){repository(owner:$o,name:$r){${ask.map((n) => `i${n}:issue(number:${n}){comments(last:100){nodes{body createdAt authorAssociation author{login}}}}`).join(" ")}}}`, variables: { o: owner, r: repo } }),
  });
  if (!res.ok) throw new GithubApiError(res.status, "/graphql");
  const said = (await res.json()) as { data?: { repository?: Record<string, { comments: { nodes: Array<{ body: string; createdAt: string; authorAssociation: string; author: { login: string } | null }> } } | null> | null } };
  return ask.flatMap((n) => { const t = said.data?.repository?.[`i${n}`]; return t ? [[n, t.comments.nodes.map((c) => ({ body: c.body, created_at: c.createdAt, author_association: c.authorAssociation, user: c.author }))] as [number, Threaded[]]] : []; });
}

/**
 * What GitHub said last time, with its mark. Asked again with the mark it answers "nothing changed", which is quick and,
 * with a token, isn't counted. Kept on the server only, and by token, so nobody gets what another token could see.
 */
const seen = new Map<string, { mark: string; body: unknown; size: number }>(); let held = 0;
const HOLD = 48_000_000;
function remember(key: string, mark: string, body: unknown, size: number) {
  held -= seen.get(key)?.size ?? 0; seen.delete(key);
  if (size > HOLD / 8) return;
  seen.set(key, { mark, body, size }); held += size;
  for (const [old, was] of seen) { if (held <= HOLD) break; seen.delete(old); held -= was.size; }
}
export const forgetSeen = () => { seen.clear(); held = 0; };

async function askNow<T>(path: string, token: string | undefined, waitMs: number): Promise<T> {
  const which = path.startsWith("/search/") ? "search" : "core";
  if (Date.now() < shut[which]) throw new GithubApiError(403, path);
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "IntelliRAG",
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  const key = token && typeof window === "undefined" ? `${token} ${path}` : null, was = key ? seen.get(key) : undefined;
  if (was) headers["If-None-Match"] = was.mark;
  const res = await fetch(`https://api.github.com${path}`, { headers, signal: AbortSignal.timeout(waitMs) });
  if (res.status === 401 && token) {
    return askNow<T>(path, undefined, waitMs);
  }
  // Copied, since callers change what they get.
  if (res.status === 304 && was) { seen.delete(key!); seen.set(key!, was); return structuredClone(was.body) as T; }
  if (!res.ok) {
    if (res.status === 403 || res.status === 429) {
      const after = Number(res.headers.get("retry-after")), reset = res.headers.get("x-ratelimit-remaining") === "0" ? Number(res.headers.get("x-ratelimit-reset")) * 1000 : 0;
      // Never longer than a few minutes on its word: an hourly limit can also come back when a new token does.
      const until = Math.max(after > 0 ? Date.now() + after * 1000 : 0, reset);
      if (until > Date.now()) shut[which] = Math.min(until, Date.now() + 5 * 60_000);
      // Which limit it was, for whoever runs the server. Never what was asked, or for whom.
      if (typeof window === "undefined" && process.env.VERCEL) console.warn(`github limit: ${JSON.stringify({ which, status: res.status, limit: res.headers.get("x-ratelimit-limit"), left: res.headers.get("x-ratelimit-remaining"), after: res.headers.get("retry-after"), token: Boolean(token) })}`);
    }
    throw new GithubApiError(res.status, path);
  }
  const mark = key ? res.headers.get("etag") : null;
  if (!mark) return (await res.json()) as T;
  const text = await res.text(), body = JSON.parse(text) as T;
  remember(key!, mark, structuredClone(body), text.length * 2);
  return body;
}

export async function resolveDefaultBranch(owner: string, repo: string, token?: string): Promise<string> {
  try {
    const info = await githubApi<{ default_branch?: string }>(`/repos/${owner}/${repo}`, token);
    if (info.default_branch) return info.default_branch;
  } catch {
    // fall through
  }
  return "main";
}

export async function resolveGithubCommit(owner: string, repo: string, ref: string, token?: string) {
  const commit = await githubApi<{ sha?: string; commit?: { tree?: { sha?: string } } }>(
    `/repos/${owner}/${repo}/commits/${encodeURIComponent(ref)}`,
    token,
  );
  const sha = commit.sha;
  const treeSha = commit.commit?.tree?.sha;
  const objectId = /^[a-f0-9]{40}$/i;
  if (!sha || !treeSha || !objectId.test(sha) || !objectId.test(treeSha)) {
    throw new Error("GitHub did not return a verifiable commit and tree");
  }
  return { sha, treeSha };
}

export async function resolveGithubLocation(input: {
  owner: string;
  repo: string;
  ref: string;
  path: string;
  token?: string;
}) {
  const { owner, repo, ref, path, token } = input;
  try {
    const commit = await resolveGithubCommit(owner, repo, ref, token);
    return { ...commit, ref, path };
  } catch (error) {
    if (!path || !(error instanceof GithubApiError) ||
        (error.status !== 404 && error.status !== 422)) throw error;

    // GitHub's copied links can put a slash-delimited ref directly before the path.
    const matchingRefRoot = `/repos/${owner}/${repo}/git/matching-refs`;
    const candidates = await Promise.all(["heads", "tags"].map(async (kind) => {
      const matches = await githubApi<Array<{ ref: string }>>(
        `${matchingRefRoot}/${kind}/${encodeURIComponent(ref)}/`,
        token,
      );
      return matches.map(({ ref: match }) => match.slice(`refs/${kind}/`.length));
    }));
    const location = `${ref}/${path}`;
    const matchedRef = candidates.flat()
      .filter((candidate) => location === candidate || location.startsWith(`${candidate}/`))
      .sort((a, b) => b.length - a.length)[0];
    if (!matchedRef) throw error;
    const commit = await resolveGithubCommit(owner, repo, matchedRef, token);
    return { ...commit, ref: matchedRef, path: location.slice(matchedRef.length + 1) };
  }
}

export async function listGithubFiles(opts: {
  owner: string;
  repo: string;
  ref: string;
  prefix?: string;
  token?: string;
}): Promise<{ sha: string; files: GithubTreeEntry[] }> {
  // GitHub truncates recursive tree responses that exceed its limit. A
  // truncated listing silently ingests a partial corpus, so refuse loudly.
  // Single-file blob imports fetch the raw file without the tree API, so
  // they remain a working fallback for an over-limit repository.
  const tree = await githubApi<{ sha: string; tree: GithubTreeEntry[]; truncated?: boolean }>(
    `/repos/${opts.owner}/${opts.repo}/git/trees/${encodeURIComponent(opts.ref)}?recursive=1`,
    opts.token,
  );
  if (tree.truncated) {
    throw new Error(
      `GitHub reports the repository tree for ${opts.owner}/${opts.repo}@${opts.ref} is truncated; ` +
        "no partial corpus was indexed. Import individual files via their blob URLs instead.",
    );
  }
  return { sha: tree.sha, files: filterGithubTree(tree.tree ?? [], opts.prefix ?? "") };
}

/** The PR endpoint exposes the discussion, not the changed files. Keep each
 * patch with its own source URL and path so retrieval can cite what changed. */
export type GithubPullSnapshot = {
  number: number;
  title: string;
  body: string | null;
  state: string;
  html_url: string;
  files: Array<{ filename: string; status: string; patch?: string | null; additions?: number; deletions?: number; raw_url?: string }>;
};

/** Validate the supplied diff, not whether GitHub supplied every intended change. */
function assertCompletePatch(file: GithubPullSnapshot["files"][number]): void {
  const lines = file.patch!.split("\n");
  if (lines.at(-1) === "") lines.pop();
  let oldRemaining = 0;
  let newRemaining = 0;
  let additions = 0;
  let deletions = 0;
  let hunks = 0;
  const invalid = () => new Error(`PR patch for ${file.filename} is incomplete or inconsistent; cannot claim complete PR ingestion.`);
  for (const line of lines) {
    const header = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line);
    if (header) {
      if (oldRemaining || newRemaining) throw invalid();
      oldRemaining = Number(header[2] ?? 1);
      newRemaining = Number(header[4] ?? 1);
      if (!Number.isSafeInteger(oldRemaining) || !Number.isSafeInteger(newRemaining)) throw invalid();
      hunks++;
      continue;
    }
    if (!hunks) throw invalid();
    if (line === "\\ No newline at end of file") continue;
    if (line.startsWith(" ")) { oldRemaining--; newRemaining--; }
    else if (line.startsWith("+")) { additions++; newRemaining--; }
    else if (line.startsWith("-")) { deletions++; oldRemaining--; }
    else throw invalid();
    if (oldRemaining < 0 || newRemaining < 0) throw invalid();
  }
  if (!hunks || oldRemaining || newRemaining) throw invalid();
  for (const [declared, actual] of [[file.additions, additions], [file.deletions, deletions]]) {
    if (declared !== undefined && (!Number.isSafeInteger(declared) || declared !== actual)) throw invalid();
  }
}

export function githubPullDocuments(pr: GithubPullSnapshot, owner: string, repo: string) {
  const header = `# ${owner}/${repo} PR #${pr.number}: ${pr.title}\nState: ${pr.state}\nSource: ${pr.html_url}`;
  if (pr.files.some(file => !file.patch?.trim())) {
    throw new Error(`PR #${pr.number} has a file without a readable patch; cannot claim complete PR ingestion.`);
  }
  pr.files.forEach(assertCompletePatch);
  const files = pr.files.map(file =>
    `## ${file.filename} (${file.status})\n${file.patch!}`,
  ).join('\n\n');
  return [{
    slug: `pr-${pr.number}`, title: `PR #${pr.number}: ${pr.title}`,
    body: `${header}\n\n${pr.body ?? ''}\n\n# Changed files\n\n${files}\n\nEnd of PR diff.`,
    filepath: null, chunkKind: 'prose' as const, sourceUri: pr.html_url,
  }];
}
