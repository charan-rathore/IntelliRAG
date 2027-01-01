/**
 * Everything GitHub can say about a pull request without reading the repo.
 * Runs in the visitor's own browser on the site and in Node for the MCP
 * server, so `ask` is whoever can reach the GitHub API. No AI is involved.
 */
import { calmPost } from "./calm";
import { asked, familyOf, isTest, type Asked, type Neighbours, type PullFile } from "./pr-review";

export type Earlier = { number: number; issue: number; url: string; state: "open" | "closed" | "merged" };
export type First = { path: string; changes: number; fixes: number };
export type Kind = "code" | "tests" | "docs" | "made";
export type Pull = {
  repo: string; number: number; title: string; url: string; state: "open" | "closed" | "merged" | "not open yet"; head: string; from?: string;
  files: number; unread: number; lines: Record<Kind, number>; issues: number[]; earlier: Earlier[] | null; first: First[]; asked: Asked[]; touched: string[];
};
export type Review = Pull & { around: Neighbours | null };
type Ask = <T>(path: string) => Promise<T>;

/** owner/name#12, or a link to any tab of a pull request. */
export function pullFrom(text: string): { repo: string; number: number } | null {
  const m = /^(?:https?:\/\/)?(?:www\.)?(?:github\.com\/)?([\w-]+\/[\w.-]+?)(?:\/pulls?\/|#)(\d{1,7})(?:[/?#].*)?$/i.exec(text.trim());
  return m ? { repo: m[1]!, number: Number(m[2]) } : null;
}

export type Pushed = { repo: string; branch: string; owner?: string; name?: string; base?: string };
/** A branch nobody has opened yet: the link `git push` prints, or GitHub's own compare page. */
export function pushedFrom(text: string): Pushed | null {
  const m = /^(?:https?:\/\/)?(?:www\.)?github\.com\/([\w-]+\/[\w.-]+)\/(pull\/new|compare)\/([^?#\s]+)/i.exec(text.trim());
  if (!m) return null;
  let rest: string;
  try { rest = decodeURIComponent(m[3]!).replace(/\/$/, ""); } catch { return null; }
  if (/pull/i.test(m[2]!)) return { repo: m[1]!, branch: rest };
  const [base, head] = rest.includes("...") ? rest.split("...", 2) as [string, string] : [undefined, rest], at = head.split(":");
  const branch = at.at(-1)!;
  if (!branch || at.length > 3) return null;
  return { repo: m[1]!, branch, ...(base && { base }), ...(at.length > 1 && { owner: at[0]! }), ...(at.length > 2 && { name: at[1]! }) };
}

/** The issues a pull request says it closes, read the way GitHub reads them. The same as integrations/prove/attempts.mjs. */
export function closes(text: string | null, repo: string): number[] {
  const said = calmPost(text).replace(/<!--[\s\S]*?-->/g, "").replace(/```[\s\S]*?```/g, ""), out = new Set<number>();
  for (const m of said.matchAll(/\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?):?\s+(?:([\w.-]+\/[\w.-]+)?#|https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/issues\/)(\d+)\b/gi)) {
    const where = m[1] ?? m[2];
    if (!where || where.toLowerCase() === repo.toLowerCase()) out.add(Number(m[3]));
  }
  return [...out];
}

const MADE = /\.lock$|lock\.(?:json|ya?ml)$|go\.sum$|\.min\.|zz_generated|_pb2|\.pb\.|\.(?:snap|svg|map)$|(?:^|\/)(?:vendor|node_modules|dist|gen(?:erated)?)\//i;
const DOCS = /\.(?:mdx?|rst|txt|adoc)$|(?:^|\/)docs?\/|CHANGE|LICENSE/i;
export const kindOf = (path: string): Kind => (MADE.test(path) ? "made" : isTest(path) ? "tests" : DOCS.test(path) ? "docs" : "code");
/** The same as integrations/prove/order.mjs, which was measured (eval/review-order). */
const FIX = /\b(?:fix(?:es|ed)?|bug|regression|crash|hotfix)\b|:bug:|🐛/i, BOT = /\bbump\b|dependabot|renovate|translation|update dependency|release|version/i;
/** Files whose history is looked up. Each is one request, and a visitor has sixty an hour. */
const LOOKED_UP = 6;

type Opened = Pick<Pull, "repo" | "number" | "title" | "url" | "state" | "head" | "from" | "files"> & { said: string; by?: string; at: string; base: string };
async function readChange(o: Opened, files: PullFile[] | Promise<PullFile[]>, ask: Ask): Promise<Pull> {
  const { said, by, at, base, ...pull } = o, { repo, number } = o, issues = closes(said, repo).slice(0, 3);
  const [read, earlier] = await Promise.all([
    files,
    Promise.all(issues.map(async (issue) => {
      type Found = { items: Array<{ number: number; html_url: string; state: "open" | "closed"; created_at: string; title: string; body: string | null; user: { login: string } | null; pull_request?: { merged_at: string | null } }> };
      const { items } = await ask<Found>(`/search/issues?per_page=50&sort=created&q=${encodeURIComponent(`repo:${repo} is:pr ${issue} in:body,title`)}`);
      return items.filter((p) => p.number !== number && p.user?.login !== by && p.created_at < at && closes(`${p.title}\n${p.body ?? ""}`, repo).includes(issue))
        .map((p): Earlier => ({ number: p.number, issue, url: p.html_url, state: p.pull_request?.merged_at ? "merged" : p.state }));
      // "Nobody tried" and "couldn't look" are different answers.
    })).then((all) => [...new Map(all.flat().map((e) => [e.number, e])).values()].sort((a, b) => b.number - a.number)).catch(() => null),
  ]);
  const lines: Pull["lines"] = { code: 0, tests: 0, docs: 0, made: 0 };
  for (const f of read) lines[kindOf(f.filename)] += f.additions + f.deletions;
  const code = read.filter((f) => f.status !== "added" && f.status !== "removed" && kindOf(f.filename) === "code");
  // One or two files need no order.
  const since = new Date(Date.parse(at) - 5 * 365 * 864e5).toISOString();
  const first = code.length < 3 ? [] : (await Promise.all([...code].sort((a, b) => b.additions + b.deletions - a.additions - a.deletions).slice(0, LOOKED_UP).map(async (f) => {
    const log = await ask<Array<{ commit: { message: string } }>>(`/repos/${repo}/commits?${new URLSearchParams({ sha: base, path: f.previous_filename ?? f.filename, since, per_page: "100" })}`).catch(() => []);
    const said = log.map((c) => c.commit.message.split("\n")[0]!);
    return { path: f.filename, changes: said.length, fixes: said.filter((s) => FIX.test(s) && !BOT.test(s)).length };
  }))).filter((f) => f.fixes > 0).sort((a, b) => b.changes + 2 * b.fixes - (a.changes + 2 * a.fixes) || (a.path < b.path ? -1 : 1));
  return { ...pull, unread: pull.files - read.filter((f) => f.patch || !familyOf(f.filename)).length, lines, issues, earlier, first, asked: asked(read), touched: read.map((f) => f.filename) };
}

export async function readPull(repo: string, number: number, ask: Ask): Promise<Pull> {
  type Pr = { title: string; body: string | null; state: "open" | "closed"; merged_at: string | null; created_at: string; html_url: string; changed_files: number; user: { login: string } | null; head: { sha: string }; base: { sha: string } };
  const pr = await ask<Pr>(`/repos/${repo}/pulls/${number}`), pages = Math.min(3, Math.ceil(pr.changed_files / 100));
  const files = Promise.all(Array.from({ length: pages }, (_, i) => ask<PullFile[]>(`/repos/${repo}/pulls/${number}/files?per_page=100&page=${i + 1}`))).then((p) => p.flat());
  return readChange({ repo, number, title: pr.title, url: pr.html_url, state: pr.merged_at ? "merged" : pr.state, head: pr.head.sha, files: pr.changed_files, said: `${pr.title}\n${pr.body ?? ""}`, by: pr.user?.login, at: pr.created_at, base: pr.base.sha }, files, ask);
}

/** There's a branch, but nothing on it that the project doesn't have. */
export class NothingNew extends Error {}
/** The same reading, before anybody else has seen it. `now` is only for tests. */
export async function readPushed(p: Pushed, ask: Ask, now = new Date()): Promise<Pull> {
  type Repo = { full_name: string; name: string; default_branch: string; owner: { login: string }; parent?: { full_name: string; default_branch: string } };
  type Compared = { files?: PullFile[]; commits: Array<{ sha: string; commit: { message: string } }>; merge_base_commit: { sha: string } };
  // `git push` links to the copy. What it will be compared with is the project it was copied from.
  const named = await ask<Repo>(`/repos/${p.repo}`), copy = p.owner ? null : named.parent, into = copy ?? named;
  const owner = p.owner ?? named.owner.login, name = p.name ?? (copy ? named.name : undefined), base = p.base ?? into.default_branch;
  const range = `${encodeURIComponent(base)}...${[owner, name, p.branch].filter(Boolean).map((x) => encodeURIComponent(x!)).join(":")}`;
  const c = await ask<Compared>(`/repos/${into.full_name}/compare/${range}?per_page=100`), files = c.files ?? [], last = c.commits.at(-1);
  if (!last || !files.length) throw new NothingNew();
  const own = c.commits.filter((x) => !/^Merge /.test(x.commit.message));
  // GitHub names it the same way: the commit when there's one, the branch when there are more.
  const title = own.length === 1 ? own[0]!.commit.message.split("\n")[0]! : p.branch.split("/").at(-1)!.replace(/[-_]+/g, " ").replace(/^./, (x) => x.toUpperCase());
  return readChange({ repo: into.full_name, number: 0, title, url: `https://github.com/${into.full_name}/compare/${range}`, state: "not open yet", head: last.sha, from: `${owner}/${name ?? into.full_name.split("/")[1]}`, files: files.length, said: own.map((x) => x.commit.message).join("\n"), by: owner, at: now.toISOString(), base: c.merge_base_commit.sha }, files, ask);
}

/** GitHub's own form, with what they wrote already in it. Null when it's too long for a link. */
export function openWith(r: Pick<Pull, "url" | "title">, body: string): string | null {
  const url = `${r.url}?${new URLSearchParams({ expand: "1", title: r.title, body })}`;
  return url.length > 7500 ? null : url;
}

const times = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
/** What to ask the author, ready to paste. Only things that were found, each with where. */
export function questions(r: Review): string[] {
  const out: string[] = [], tried = (r.earlier ?? []).filter((e) => e.state !== "merged"), done = (r.earlier ?? []).filter((e) => e.state === "merged");
  if (done.length) out.push(`${done.map((e) => `#${e.number}`).join(" and ")} already fixed #${done[0]!.issue} and ${done.length === 1 ? "was" : "were"} merged. What's left to fix?`);
  if (tried.length) out.push(`${tried.slice(0, 3).map((e) => `#${e.number}`).join(", ")} tried this before. What's different this time?`);
  for (const l of r.around?.left.slice(0, 4) ?? []) out.push(l.how === "gone" ? `\`${l.name}()\` is gone, but \`${l.places[0]!.path}:${l.places[0]!.line}\` still calls it${l.count > 1 ? ` (${times(l.count, "place")} in all)` : ""}. Is that meant?` : `\`${l.name}()\` now takes \`${l.now!.slice(l.name.length + 1, -1).slice(0, 120)}\`. ${l.count === 1 ? `Does the call in \`${l.places[0]!.path}:${l.places[0]!.line}\` still work? It isn't part of this change.` : `Do the ${times(l.count, "call")} outside this pull request still work, like \`${l.places[0]!.path}:${l.places[0]!.line}\`?`}`);
  for (const t of r.around?.twins.slice(0, 4) ?? []) out.push(`There's already a \`${t.name}()\` in \`${t.place.path}:${t.place.line}\`. Could this use that one, or does it do something else?`);
  if (r.issues.length && r.lines.code && !r.lines.tests) out.push("Is there a test that fails without this change?");
  return out;
}
