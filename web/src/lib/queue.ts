/**
 * A project's whole queue, sorted by what somebody has to decide.
 *
 * Reading three hundred pull requests one by one takes nine hundred requests, and a visitor has sixty an hour.
 * GitHub's search already knows which are approved, which have changes asked for and which fail their checks, and
 * the project's newest comments come in one list. So about ten searches and five lookups cover the queue.
 * Fixed rules, no AI, and nothing about who the author is. Each pull request lands in one pile, with the reason.
 */
import { closes } from "./pr-review-run";
import { robot } from "./whose-turn";

type Ask = <T>(path: string) => Promise<T>;
type User = { login: string; type?: string } | null;
export type Pile = "merge" | "same" | "done" | "answered" | "unread" | "theirs" | "quiet";
/** The ones that need the project, cheapest decision first. */
export const YOURS: Pile[] = ["merge", "same", "done", "answered", "unread"];
export type Waiting = { number: number; title: string; url: string; author: string; opened: number; draft: boolean; comments: number; issues: number[]; pile: Pile; why: string };
export type Queue = { repo: string; total: number; bots: number; rows: Waiting[]; /** Issues with more than one person on them. */ same: Array<{ issue: number; numbers: number[] }> };

type Item = { number: number; title: string; html_url: string; body: string | null; user: User; created_at: string; updated_at: string; draft?: boolean; comments: number };
type Found = { total_count: number; items: Item[] };
type Comment = { user: User; body: string | null; created_at: string; author_association?: string; issue_url?: string; pull_request_url?: string };
export type Word = { by: string; inside: boolean; at: number };
type Closed = { state: "open" | "closed"; state_reason?: string | null; closed_at: string | null; pull_request?: unknown };

const PAGE = 100, INSIDE = /^(?:OWNER|MEMBER|COLLABORATOR)$/, DAY = 86_400_000;
const ago = (days: number) => (days < 1 ? "today" : days === 1 ? "yesterday" : days < 60 ? `${days} days ago` : `${Math.round(days / 30)} months ago`);
const and = (all: string[]) => (all.length < 2 ? all.join("") : `${all.slice(0, -1).join(", ")} and ${all.at(-1)}`);

/** A list from search, newest change first. When it was cut short, anything that changed before its last item is unknown. */
type Listed = { has: Set<number>; since: number };
const listed = (all: Item[], total: number): Listed => ({ has: new Set(all.map((i) => i.number)), since: all.length < total ? Date.parse(all.at(-1)?.updated_at ?? "") || Infinity : 0 });

export function sortQueue(repo: string, total: number, items: Item[], l: { approved: Listed; changes: Listed; failing: Listed }, words: Map<number, Word[]>, closed: Map<number, Closed>, now = Date.now()): Queue {
  const people = items.filter((i) => !robot(i.user)), named = new Map<number, Item[]>();
  const issuesOf = new Map(people.map((i) => [i.number, closes(`${i.title}\n${i.body ?? ""}`, repo).filter((n) => n !== i.number)]));
  for (const i of people) for (const n of issuesOf.get(i.number)!) named.set(n, [...(named.get(n) ?? []), i]);
  // One person's two halves of a fix aren't a race.
  const same = [...named].filter(([n, all]) => !closed.has(n) && new Set(all.map((i) => i.user!.login)).size > 1)
    .map(([issue, all]) => ({ issue, numbers: all.sort((a, b) => a.created_at < b.created_at ? -1 : 1).map((i) => i.number) })).sort((a, b) => b.numbers.length - a.numbers.length || a.issue - b.issue);
  const rows = people.map((i): Waiting => {
    const me = i.user!.login.toLowerCase(), said = words.get(i.number) ?? [], last = said.at(-1), theirs = said.filter((w) => w.inside && w.by.toLowerCase() !== me).at(-1);
    const at = Date.parse(i.updated_at), knows = (x: Listed) => at > x.since || x.has.has(i.number);
    const approved = l.approved.has.has(i.number), failing = l.failing.has.has(i.number), changes = l.changes.has.has(i.number);
    const issues = issuesOf.get(i.number)!, over = issues.length > 0 && issues.every((n) => closed.has(n)), race = same.find((s) => s.numbers.includes(i.number));
    const row = (pile: Pile, why: string): Waiting => ({ number: i.number, title: i.title, url: i.html_url, author: i.user!.login, opened: Date.parse(i.created_at), draft: Boolean(i.draft), comments: i.comments, issues, pile, why });
    const spoke = last && last.by.toLowerCase() === me && theirs && theirs.at < last.at;
    if (over && !i.draft) { const c = closed.get(issues[0]!)!; return row("done", `${and(issues.map((n) => `#${n}`))} ${issues.length > 1 ? "are" : "is"} closed${c.closed_at ? `, ${ago(Math.floor((now - Date.parse(c.closed_at)) / DAY))}` : ""}${c.state_reason === "not_planned" ? ", as not planned" : ""}.`); }
    if (race) return row("same", `${race.numbers.length} pull requests are open for #${race.issue}.${approved ? " This one is approved." : ""}${failing ? " A check fails on this one." : ""}${i.draft ? " This one is still a draft." : ""}`);
    if (i.draft) return row("theirs", "Still a draft.");
    if (approved && !failing && knows(l.failing)) return row("merge", "Approved, and no check fails.");
    if (spoke && !failing) return row("answered", `${theirs.by} wrote ${ago(Math.floor((now - theirs.at) / DAY))}. They answered ${ago(Math.floor((now - last.at) / DAY))}.`);
    if (failing) return row("theirs", approved ? "Approved, but a check fails." : "A check fails.");
    if (changes) return row("theirs", "Changes were asked for.");
    if (theirs) return row("theirs", `${theirs.by} had the last word, ${ago(Math.floor((now - theirs.at) / DAY))}.`);
    if (!i.comments && !said.length && knows(l.approved) && knows(l.changes)) return row("unread", `Opened ${ago(Math.floor((now - Date.parse(i.created_at)) / DAY))}. Nobody has replied.`);
    return row("quiet", `Last changed ${ago(Math.floor((now - at) / DAY))}.`);
  });
  const first = new Map(same.flatMap((s, k) => s.numbers.map((n, j) => [n, k * 1000 + j] as const)));
  // Races stay together. Everything else: whoever has waited longest comes first.
  rows.sort((a, b) => (a.pile === "same" && b.pile === "same" ? first.get(a.number)! - first.get(b.number)! : a.opened - b.opened));
  return { repo, total, bots: items.length - people.length, rows, same };
}

/** What people said last, by pull request, oldest first. Orders to bots and bots themselves aren't people. */
export function wordsIn(all: Comment[]): Map<number, Word[]> {
  const out = new Map<number, Word[]>();
  for (const c of [...all].sort((a, b) => (a.created_at < b.created_at ? -1 : 1))) {
    const n = Number((c.pull_request_url ?? c.issue_url ?? "").split("/").at(-1));
    if (!n || robot(c.user) || !c.body?.trim() || /^\s*(?:\/[a-z][\w-]*[^\n]*\s*)+$/i.test(c.body)) continue;
    out.set(n, [...(out.get(n) ?? []), { by: c.user!.login, inside: INSIDE.test(c.author_association ?? ""), at: Date.parse(c.created_at) }]);
  }
  return out;
}

/** `seen` is called with the titles as soon as they arrive, so the wait shows real ones. */
export async function readQueue(repo: string, ask: Ask, seen: (total: number, titles: string[]) => void = () => {}, now = Date.now()): Promise<Queue> {
  const find = async (q: string, pages: number, full = 0) => {
    const at = (p: number) => ask<Found>(`/search/issues?q=${encodeURIComponent(`repo:${repo} ${q}`)}&sort=updated&order=desc&per_page=${PAGE}&page=${p}`), first = await at(1), all = [...first.items];
    if (full) seen(first.total_count, first.items.map((i) => i.title));
    const more = await Promise.all(Array.from({ length: Math.min(pages, Math.ceil(first.total_count / PAGE)) - 1 }, (_, i) => at(i + 2)));
    for (const m of more) all.push(...m.items);
    return { total: first.total_count, all: [...new Map(all.map((i) => [i.number, i])).values()] };
  };
  // Ten searches a minute is all anyone gets, so each has a fixed share.
  const open = await find("is:pr is:open", 3, 1);
  if (!open.total) return { repo, total: 0, bots: 0, rows: [], same: [] };
  const [approved, changes, failing, linked, ...said] = await Promise.all([
    find("is:pr is:open review:approved", 2), find("is:pr is:open review:changes_requested", 2), find("is:pr is:open status:failure", 1), find("is:issue is:open linked:pr", 2),
    ...[1, 2, 3].map((p) => ask<Comment[]>(`/repos/${repo}/issues/comments?sort=created&direction=desc&per_page=${PAGE}&page=${p}`)),
    ...[1, 2].map((p) => ask<Comment[]>(`/repos/${repo}/pulls/comments?sort=created&direction=desc&per_page=${PAGE}&page=${p}`)),
  ]);
  // An open pull request that closes an open issue is linked to it. One that isn't on that list gets looked up, so "closed" is read and never guessed.
  const alive = new Set(linked.all.map((i) => i.number)), ask4 = [...new Set(open.all.filter((i) => !robot(i.user)).flatMap((i) => closes(`${i.title}\n${i.body ?? ""}`, repo)))].filter((n) => !alive.has(n)).slice(0, 20);
  const closed = new Map<number, Closed>();
  await Promise.all(ask4.map((n) => ask<Closed>(`/repos/${repo}/issues/${n}`).then((i) => { if (i.state === "closed" && !i.pull_request) closed.set(n, i); }, () => {})));
  return sortQueue(repo, open.total, open.all, { approved: listed(approved.all, approved.total), changes: listed(changes.all, changes.total), failing: listed(failing.all, failing.total) }, wordsIn(said.flat()), closed, now);
}

/** Something kind to paste. Closing one well is why people come back. */
export function noteFor(w: Waiting, q: Queue): string | null {
  if (w.pile === "done") return `Thanks for this. ${and(w.issues.map((n) => `#${n}`))} ${w.issues.length > 1 ? "are" : "is"} closed now, so I think this is covered. If something is still broken without your change, tell me what and I'll look again.`;
  const race = w.pile === "same" ? q.same.find((s) => s.numbers.includes(w.number)) : null;
  return race ? `Thanks for picking up #${race.issue}. ${and(race.numbers.map((n) => `#${n}`))} all fix it, and we'll take one. If yours covers something the others don't, tell us what.` : null;
}

/** "owner/name" or its link, and not a pull request or a branch in it. */
export function projectFrom(text: string): string | null {
  const m = /^(?:https?:\/\/)?(?:www\.)?(?:github\.com\/)?([a-z\d](?:[a-z\d-]{0,38})\/[\w.-]{1,100}?)(?:\.git)?(?:\/pulls)?\/?$/i.exec(text.trim());
  return m ? m[1]! : null;
}
