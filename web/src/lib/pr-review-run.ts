/**
 * Everything GitHub can say about a pull request without reading the repo.
 * Runs in the visitor's own browser on the site and in Node for the MCP
 * server, so `ask` is whoever can reach the GitHub API. No AI is involved.
 */
import { asked, familyOf, isTest, type Asked, type Neighbours, type PullFile } from "./pr-review";

export type Earlier = { number: number; issue: number; url: string; state: "open" | "closed" | "merged" };
export type First = { path: string; changes: number; fixes: number };
export type Kind = "code" | "tests" | "docs" | "made";
export type Pull = {
  repo: string; number: number; title: string; url: string; state: "open" | "closed" | "merged"; head: string;
  files: number; unread: number; lines: Record<Kind, number>; issues: number[]; earlier: Earlier[] | null; first: First[]; asked: Asked[]; touched: string[];
};
export type Review = Pull & { around: Neighbours | null };
type Ask = <T>(path: string) => Promise<T>;

/** owner/name#12, or a link to any tab of a pull request. */
export function pullFrom(text: string): { repo: string; number: number } | null {
  const m = /^(?:https?:\/\/)?(?:www\.)?(?:github\.com\/)?([\w-]+\/[\w.-]+?)(?:\/pulls?\/|#)(\d{1,7})(?:[/?#].*)?$/i.exec(text.trim());
  return m ? { repo: m[1]!, number: Number(m[2]) } : null;
}

/** The issues a pull request says it closes, read the way GitHub reads them. The same as integrations/prove/attempts.mjs. */
export function closes(text: string | null, repo: string): number[] {
  const said = (text ?? "").replace(/<!--[\s\S]*?-->/g, "").replace(/```[\s\S]*?```/g, ""), out = new Set<number>();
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

export async function readPull(repo: string, number: number, ask: Ask): Promise<Pull> {
  type Pr = { title: string; body: string | null; state: "open" | "closed"; merged_at: string | null; created_at: string; html_url: string; changed_files: number; user: { login: string } | null; head: { sha: string }; base: { sha: string } };
  const pr = await ask<Pr>(`/repos/${repo}/pulls/${number}`), pages = Math.min(3, Math.ceil(pr.changed_files / 100));
  const issues = closes(`${pr.title}\n${pr.body ?? ""}`, repo).slice(0, 3);
  const [files, earlier] = await Promise.all([
    Promise.all(Array.from({ length: pages }, (_, i) => ask<PullFile[]>(`/repos/${repo}/pulls/${number}/files?per_page=100&page=${i + 1}`))).then((p) => p.flat()),
    Promise.all(issues.map(async (issue) => {
      type Found = { items: Array<{ number: number; html_url: string; state: "open" | "closed"; created_at: string; title: string; body: string | null; user: { login: string } | null; pull_request?: { merged_at: string | null } }> };
      const { items } = await ask<Found>(`/search/issues?per_page=50&sort=created&q=${encodeURIComponent(`repo:${repo} is:pr ${issue} in:body,title`)}`);
      return items.filter((p) => p.number !== number && p.user?.login !== pr.user?.login && p.created_at < pr.created_at && closes(`${p.title}\n${p.body ?? ""}`, repo).includes(issue))
        .map((p): Earlier => ({ number: p.number, issue, url: p.html_url, state: p.pull_request?.merged_at ? "merged" : p.state }));
      // "Nobody tried" and "couldn't look" are different answers.
    })).then((all) => [...new Map(all.flat().map((e) => [e.number, e])).values()].sort((a, b) => b.number - a.number)).catch(() => null),
  ]);
  const lines: Pull["lines"] = { code: 0, tests: 0, docs: 0, made: 0 };
  for (const f of files) lines[kindOf(f.filename)] += f.additions + f.deletions;
  const code = files.filter((f) => f.status !== "added" && f.status !== "removed" && kindOf(f.filename) === "code");
  // One or two files need no order.
  const since = new Date(Date.parse(pr.created_at) - 5 * 365 * 864e5).toISOString();
  const first = code.length < 3 ? [] : (await Promise.all([...code].sort((a, b) => b.additions + b.deletions - a.additions - a.deletions).slice(0, LOOKED_UP).map(async (f) => {
    const log = await ask<Array<{ commit: { message: string } }>>(`/repos/${repo}/commits?${new URLSearchParams({ sha: pr.base.sha, path: f.previous_filename ?? f.filename, since, per_page: "100" })}`).catch(() => []);
    const said = log.map((c) => c.commit.message.split("\n")[0]!);
    return { path: f.filename, changes: said.length, fixes: said.filter((s) => FIX.test(s) && !BOT.test(s)).length };
  }))).filter((f) => f.fixes > 0).sort((a, b) => b.changes + 2 * b.fixes - (a.changes + 2 * a.fixes) || (a.path < b.path ? -1 : 1));
  return { repo, number, title: pr.title, url: pr.html_url, state: pr.merged_at ? "merged" : pr.state, head: pr.head.sha, files: pr.changed_files, unread: pr.changed_files - files.filter((f) => f.patch || !familyOf(f.filename)).length, lines, issues, earlier, first, asked: asked(files), touched: files.map((f) => f.filename) };
}

const times = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
/** What to ask the author, ready to paste. Only things that were found, each with where. */
export function questions(r: Review): string[] {
  const out: string[] = [], tried = (r.earlier ?? []).filter((e) => e.state !== "merged"), done = (r.earlier ?? []).filter((e) => e.state === "merged");
  if (done.length) out.push(`${done.map((e) => `#${e.number}`).join(" and ")} already fixed #${done[0]!.issue} and ${done.length === 1 ? "was" : "were"} merged. What's left to fix?`);
  if (tried.length) out.push(`${tried.slice(0, 3).map((e) => `#${e.number}`).join(", ")} tried this before. What's different this time?`);
  for (const l of r.around?.left.slice(0, 4) ?? []) out.push(l.how === "gone" ? `\`${l.name}()\` is gone, but \`${l.places[0]!.path}:${l.places[0]!.line}\` still calls it${l.count > 1 ? ` (${times(l.count, "place")} in all)` : ""}. Is that meant?` : `\`${l.name}()\` now takes \`${l.now!.slice(l.name.length + 1, -1).slice(0, 120)}\`. Do the ${times(l.count, "call")} outside this pull request still work, like \`${l.places[0]!.path}:${l.places[0]!.line}\`?`);
  for (const t of r.around?.twins.slice(0, 4) ?? []) out.push(`There's already a \`${t.name}()\` in \`${t.place.path}:${t.place.line}\`. Could this use that one, or does it do something else?`);
  if (r.issues.length && r.lines.code && !r.lines.tests) out.push("Is there a test that fails without this change?");
  return out;
}
