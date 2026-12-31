/**
 * Whose turn is it? For every pull request somebody has open: is it waiting on them, or on the project,
 * and what's the next thing to do. GitHub shows that a review is "required", and not that you were asked
 * something nine days ago. Decided from what GitHub records, by fixed rules, so the same page gives the same answer.
 */
const DAY = 86_400_000;
/** How long volunteers get before one follow-up is fair. */
export const PATIENCE = 7;
/** More than this many waiting in one project, and the next one only makes the pile longer. */
export const PILE = 2;

export type Happened = {
  event?: string;
  state?: string;
  created_at?: string;
  submitted_at?: string;
  committer?: { date?: string };
  user?: { login: string; type?: string } | null;
  actor?: { login: string; type?: string } | null;
  author_association?: string;
  body?: string | null;
  comments?: Array<{ user?: { login: string; type?: string } | null; author_association?: string; created_at?: string; body?: string | null }>;
};
export type Mine = { repo: string; number: number; title: string; url: string; opened: string; author: string; draft: boolean };
export type Turn = { who: "you" | "them"; what: string; why: string; since: number };
export type Row = Mine & { turn: Turn };

type Said = { by: string; inside: boolean; stranger: boolean; at: number; body: string; kind: "word" | "approved" | "changes" | "dismissed" };
const INSIDE = /^(?:OWNER|MEMBER|COLLABORATOR)$/;
export const robot = (u?: { login: string; type?: string } | null) => !u || u.type === "Bot" || /\[bot\]$|-(?:bot|robot)$|^(?:codecov|copilot|k8s-ci-robot)\b/i.test(u.login);
/** "/lgtm", "/rerun-failed": an order to a bot, not something said to a person. */
export const order = (body: string) => Boolean(body.trim()) && body.split("\n").every((l) => !l.trim() || /^\s*\/[a-z]/i.test(l));
/** "Thanks", "LGTM", "+1": kind, and nothing to answer. */
const nod = (body: string) => /^\W*(?:thanks?(?: you)?|thx|lgtm|looks good(?: to me)?|\+1|nice(?: work| one)?|great(?: work)?|done|merged?)\b[^?\n]{0,40}$/i.test(body.trim());
const ago = (days: number) => (days < 1 ? "today" : days === 1 ? "yesterday" : `${days} days ago`);
const quote = (body: string) => {
  const line = body.replace(/```[\s\S]*?(?:```|$)|<!--[\s\S]*?-->|^>.*$/gm, " ").replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[*_`#]/g, "").replace(/\s+/g, " ").trim();
  return line.length > 110 ? `${line.slice(0, 110).replace(/\s+\S*$/, "")}…` : line;
};

export function saidIn(events: Happened[]): Said[] {
  const out: Said[] = [];
  const add = (u: Happened["user"], assoc: string | undefined, at: string | undefined, body: string | null | undefined, kind: Said["kind"]) => {
    if (robot(u) || !at) return;
    if (kind === "word" && (!body?.trim() || order(body))) return;
    out.push({ by: u!.login, inside: INSIDE.test(assoc ?? ""), stranger: !INSIDE.test(assoc ?? "") && assoc !== "CONTRIBUTOR", at: Date.parse(at), body: body ?? "", kind });
  };
  for (const e of events) {
    if (e.event === "commented") add(e.user ?? e.actor, e.author_association, e.created_at, e.body, "word");
    else if (e.event === "reviewed") add(e.user, e.author_association, e.submitted_at, e.body, /^approved$/i.test(e.state ?? "") ? "approved" : /^changes_requested$/i.test(e.state ?? "") ? "changes" : /^dismissed$/i.test(e.state ?? "") ? "dismissed" : "word");
    else if (e.event === "line-commented") for (const c of e.comments ?? []) add(c.user, c.author_association, c.created_at, c.body, "word");
  }
  return out.sort((a, b) => a.at - b.at);
}

/** What the main branch says about the checks that failed here: they fail there too, they pass there, or it doesn't run them. */
export type OnMain = "fail" | "pass" | null;
export function onMain(failing: string[], main: Array<{ name: string; conclusion: string | null }>): OnMain {
  const there = failing.map((f) => main.filter((c) => c.name === f));
  if (!there.length || there.some((t) => !t.length)) return null;
  return there.every((t) => t.some((c) => FAILED.test(c.conclusion ?? ""))) ? "fail" : there.every((t) => t.every((c) => c.conclusion === "success")) ? "pass" : null;
}
const FAILED = /^(?:failure|timed_out)$/;

/** `failing`: names of checks that failed on its last commit. `mergeable`: GitHub's own word, "dirty" for a conflict. */
export function whoseTurn(pr: Mine, events: Happened[], failing: string[], mergeable: string | undefined, now: number, main: OnMain = null): Turn {
  const days = (at: number) => Math.max(0, Math.floor((now - at) / DAY));
  const said = saidIn(events), me = pr.author.toLowerCase(), isMe = (s: Said) => s.by.toLowerCase() === me;
  const pushed = Math.max(0, ...events.filter((e) => e.event === "committed" || e.event === "head_ref_force_pushed").map((e) => Date.parse(e.committer?.date ?? e.created_at ?? "")).filter(Number.isFinite));
  const mine = said.filter(isMe), theirs = said.filter((s) => !isMe(s));
  const lastWord = mine.at(-1)?.at ?? 0, lastMove = Math.max(lastWord, pushed, Date.parse(pr.opened));

  if (pr.repo.split("/")[0]!.toLowerCase() === me) return { who: "you", what: "Merge it or close it", why: `It's your own project. It last moved ${ago(days(Math.max(lastMove, theirs.at(-1)?.at ?? 0)))}.`, since: days(lastMove) };
  if (pr.draft) return { who: "you", what: "Mark it ready", why: "It's still a draft, and most people don't review those.", since: days(lastMove) };
  if (mergeable === "dirty") return { who: "you", what: "Fix the conflict", why: "It no longer fits on top of the main branch, so nobody can merge it.", since: days(lastMove) };

  // The last verdict of each reviewer counts. Many maintainers keep their membership private, and GitHub then calls
  // them contributors, so only a complete stranger's approval is left out.
  const verdicts = new Map<string, Said>();
  for (const s of theirs) if (s.kind !== "word" && !(s.kind === "approved" && s.stranger)) verdicts.set(s.by, s);
  const changes = [...verdicts.values()].filter((s) => s.kind === "changes").sort((a, b) => b.at - a.at)[0];
  const approved = [...verdicts.values()].filter((s) => s.kind === "approved").sort((a, b) => b.at - a.at)[0];
  if (changes && changes.at > lastMove) return { who: "you", what: `Answer ${changes.by}'s review`, why: `Changes were asked for ${ago(days(changes.at))}${quote(changes.body) ? `: “${quote(changes.body)}”` : "."}`, since: days(changes.at) };

  const open = theirs.filter((s) => s.kind === "word" && s.at > lastMove && !nod(s.body)), asked = open.filter((s) => s.inside).at(-1) ?? open.filter((s) => /\?/.test(s.body)).at(-1);
  if (asked) return { who: "you", what: `Answer ${asked.by}`, why: `They wrote ${ago(days(asked.at))}: “${quote(asked.body)}”`, since: days(asked.at) };
  if (failing.length) {
    const said = `${approved ? `${approved.by} approved it, but ` : ""}${failing[0]}${failing.length > 1 ? ` and ${failing.length - 1} more` : ""} failed.`;
    if (main === "fail") return { who: "them", what: "Wait for the main branch", why: `${said} The same fails on the main branch, so it isn't your change.`, since: days(lastMove) };
    if (main === "pass") return { who: "you", what: "Update your branch first", why: `${said} The main branch passes, so bring it in and see if that was all.`, since: days(lastMove) };
    return { who: "you", what: `Look at the failed ${failing.length > 1 ? "checks" : "check"}`, why: `${said} If your change can't have caused it, say so in one comment.`, since: days(lastMove) };
  }

  const quiet = days(lastMove);
  if (changes) return { who: "them", what: quiet < PATIENCE ? "Wait for the second look" : `Ask ${changes.by} to look again`, why: `You changed something after ${changes.by}'s review. GitHub's re-request button tells them.`, since: quiet };
  if (approved) return { who: "them", what: "Wait for the merge", why: `${approved.by} approved it ${ago(days(approved.at))}. Someone who can merge has to press the button.`, since: days(approved.at) };
  // Your comments since anyone else last said something. One is a follow-up; a second is pestering.
  const heard = theirs.at(-1)?.at ?? 0, unanswered = mine.filter((s) => s.kind === "word" && s.at > Math.max(heard, Date.parse(pr.opened) + DAY)).length;
  if (unanswered) return { who: "them", what: quiet < PATIENCE ? "Wait" : "Leave it, start another", why: `You wrote ${ago(days(lastWord))}, and nobody has answered yet. Asking again won't make it faster.`, since: quiet };
  if (quiet < PATIENCE) return { who: "them", what: "Wait", why: `${quiet ? `${quiet} ${quiet === 1 ? "day" : "days"}` : "Less than a day"} so far. Give volunteers about a week.`, since: quiet };
  return { who: "them", what: "One polite comment is fair", why: `Nothing has happened for ${quiet} days, and you haven't asked yet.`, since: quiet };
}

/** Yours first, oldest first: someone has been waiting on you the longest there. */
export const inOrder = (rows: Row[]) => [...rows].sort((a, b) => Number(a.turn.who === "them") - Number(b.turn.who === "them") || b.turn.since - a.turn.since);

/** Projects where you have more waiting than anyone will get through. */
export function piles(all: Mine[]): Array<{ repo: string; count: number }> {
  const n = new Map<string, number>();
  for (const p of all) if (!p.repo.toLowerCase().startsWith(`${p.author.toLowerCase()}/`)) n.set(p.repo, (n.get(p.repo) ?? 0) + 1);
  return [...n].filter(([, c]) => c > PILE).map(([repo, count]) => ({ repo, count })).sort((a, b) => b.count - a.count);
}

/** "@octocat", "octocat" or their profile's link. */
export function personFrom(text: string): string | null {
  const t = text.trim().replace(/^(?:https?:\/\/)?(?:www\.)?github\.com\//i, "").replace(/^@/, "").replace(/[/?#].*$/, (rest) => (/^\/?$|^[?#]/.test(rest) ? "" : rest));
  return /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i.test(t) ? t : null;
}

export type Ask = <T>(path: string) => Promise<T>;
/** GitHub gives an address sixty lookups an hour, and each pull request takes three or four. */
export const AT_ONCE = 10;

type Found = { total_count: number; items: Array<{ number: number; title: string; html_url: string; created_at: string; draft?: boolean; repository_url: string; user: { login: string } }> };
export async function openBy(person: string, ask: Ask): Promise<{ total: number; all: Mine[] }> {
  const found = await ask<Found>(`/search/issues?q=${encodeURIComponent(`is:pr is:open author:${person}`)}&sort=updated&order=desc&per_page=100`);
  return { total: found.total_count, all: found.items.map((i) => ({ repo: i.repository_url.split("/repos/")[1] ?? "", number: i.number, title: i.title, url: i.html_url, opened: i.created_at, author: i.user.login, draft: Boolean(i.draft) })) };
}

export async function turnOf(pr: Mine, ask: Ask, now = Date.now()): Promise<Row> {
  const at = `/repos/${pr.repo}`;
  const [pull, first] = await Promise.all([ask<{ mergeable_state?: string; head: { sha: string }; base?: { ref: string } }>(`${at}/pulls/${pr.number}`), ask<Happened[]>(`${at}/issues/${pr.number}/timeline?per_page=100`)]);
  const events = [...first];
  // The newest events are on the last page, and they're the ones that matter.
  for (let page = 2, got = first.length; got === 100 && page <= 5; page++) { const more = await ask<Happened[]>(`${at}/issues/${pr.number}/timeline?per_page=100&page=${page}`); events.push(...more); got = more.length; }
  const runs = await ask<{ check_runs: Array<{ name: string; conclusion: string | null }> }>(`${at}/commits/${pull.head.sha}/check-runs?per_page=100`).catch(() => ({ check_runs: [] }));
  const failing = runs.check_runs.filter((c) => FAILED.test(c.conclusion ?? "")).map((c) => c.name);
  const main = failing.length && pull.base ? await ask<typeof runs>(`${at}/commits/${encodeURIComponent(pull.base.ref)}/check-runs?per_page=100`).catch(() => null) : null;
  return { ...pr, turn: whoseTurn(pr, events, failing, pull.mergeable_state, now, main && onMain(failing, main.check_runs)) };
}
