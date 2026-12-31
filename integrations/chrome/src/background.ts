/**
 * The half that talks to the network. The page never sees a key: it asks "what about this issue?" and gets
 * sentences back. Nothing is asked until somebody presses the button.
 */
import type { Jev } from "../../../web/src/lib/jev";
import type { PullFile } from "../../../web/src/lib/pr-review";
import { questions, readPull, type Review } from "../../../web/src/lib/pr-review-run";
import { certain, secondLook } from "../../../web/src/lib/second-look";
import { readQueue, YOURS } from "../../../web/src/lib/queue";
import { GithubApiError, githubApi } from "../../../web/src/lib/rag/github";
import { scoutRepository, type ScoutResult, type Shelf } from "../../../web/src/lib/rag/issue-scout-run";
import { freeOf } from "../../../web/src/lib/rag/issue-worth";
import { answerOf } from "../../../web/src/lib/rag/welcome";
import type { Neighbours } from "../../../web/src/lib/pr-review";
import type { Ask, Card, Line, Reply } from "./types";

const SITE = "https://tryintellirag.vercel.app";
const REPO = /^[\w-]{1,39}\/[\w.-]{1,100}$/;
type Kept = { github?: string; jev?: string; jevUrl?: string };
const kept = async (): Promise<Kept> => (await chrome.storage.local.get(["github", "jev", "jevUrl"])) as Kept;
const jevOf = (k: Kept): Jev | null => (k.jev || k.jevUrl ? { key: k.jev || undefined, url: k.jevUrl || undefined } : null);
const cap = (t: string) => t[0]!.toUpperCase() + t.slice(1);
const gh = (repo: string, path: string, line?: number, at = "HEAD") => `https://github.com/${repo}/blob/${at}/${path.split("/").map(encodeURIComponent).join("/")}${line ? `#L${line}` : ""}`;

/** Our server first, since it reads the code too. When GitHub has told it to stop, this browser asks for itself. */
const shelf: Shelf = new Map();
async function scout(repo: string, k: Kept): Promise<ScoutResult> {
  const res = await fetch(`${SITE}/api/issues?${new URLSearchParams({ repo, limit: "1" })}`, { signal: AbortSignal.timeout(45_000) }).catch(() => null);
  const body = res && ((await res.json().catch(() => null)) as (ScoutResult & { error?: string; code?: string }) | null);
  if (res?.ok && body) return body;
  if (res && body?.code !== "rate_limited") throw new Error(body?.error ?? "Something went wrong.");
  return scoutRepository({ repo, limit: 1, token: k.github }, { last: true, shelf, fromCode: async () => null });
}

async function issue(repo: string, number: number, k: Kept): Promise<Reply> {
  const r = await scout(`${repo}/issues/${number}`, k), p = r.picks.find((x) => x.number === number);
  if (!p) return { ok: false, why: r.notes[0] ?? "This issue couldn't be read just now." };
  const free = freeOf(p), w = r.welcome, work = p.reasons.filter((x) => x.about === "work");
  const rows: Card["rows"] = [
    { ask: "Can I take it?", answer: free.answer, tone: free.answer === "Yes" ? "yes" : p.pickable ? "so" : "no", lines: free.why.slice(0, 3).map((text) => ({ text })) },
    { ask: "Does it matter?", answer: p.wanted ? cap(p.wanted) : "To one person so far", tone: p.wanted ? "yes" : "so", lines: p.matters.slice(0, 3).map((text) => ({ text })) },
    { ask: "Will they merge it?", answer: answerOf(w).replace(/\.$/, ""), tone: w?.mood === "good" ? "yes" : w?.mood === "shut" ? "no" : "so", lines: w ? [{ text: w.say }] : [] },
  ];
  if (p.leads.length) rows.push({ ask: "Where do I look?", answer: p.leads[0]!.path.split("/").at(-1)!, tone: "so", lines: p.leads.slice(0, 3).map((l) => ({ text: `${l.path}: ${l.why}`, href: gh(repo, l.path) })) });
  if (work.length) rows.push({ ask: "What's the work like?", answer: work[0]!.sign === "+" ? "Clear enough to start" : "Read this first", tone: work[0]!.sign === "+" ? "yes" : "so", lines: work.slice(0, 3).map((x) => ({ text: x.text })) });
  return { ok: true, card: { title: `#${number}`, rows, more: { text: "Open the full plan", href: `${SITE}/issues?${new URLSearchParams({ repo: `${repo}/issues/${number}` })}` } } };
}

async function pull(repo: string, number: number, mine: boolean, k: Kept): Promise<Reply> {
  // Everything GitHub said is kept for a moment, so the files aren't asked for twice.
  const said = new Map<string, unknown>(), ask = async <T,>(path: string) => { const r = await githubApi<T>(path, k.github); said.set(path, r); return r; };
  const p = await readPull(repo, number, ask), raw = said.get(`/repos/${repo}/pulls/${number}`) as { mergeable_state?: string; base: { ref: string }; body: string | null; title: string } | undefined;
  const files = [...said].filter(([path]) => path.startsWith(`/repos/${repo}/pulls/${number}/files`)).flatMap(([, r]) => r as PullFile[]);
  const near = await fetch(`${SITE}/api/review`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ repo, head: p.head, asked: p.asked, touched: p.touched.slice(0, 300) }), signal: AbortSignal.timeout(45_000) }).then(async (r) => (r.ok ? ((await r.json()) as Neighbours) : null)).catch(() => null);
  const r: Review = { ...p, around: near }, left = near?.left ?? [], twins = near?.twins ?? [], sure = certain(files), tried = (p.earlier ?? []).filter((e) => e.state !== "merged"), done = (p.earlier ?? []).filter((e) => e.state === "merged");
  const at = (path: string, line: number) => gh(repo, path, line, p.head);
  const missed: Line[] = [
    ...left.flatMap((l) => l.places.slice(0, 2).map((x): Line => ({ text: `${x.path}:${x.line} still calls ${l.name}(), which ${l.how === "gone" ? "is gone" : `now takes ${l.now!.slice(l.name.length)}`}`, href: at(x.path, x.line) }))),
    ...twins.map((t): Line => ({ text: `${t.path} adds ${t.name}(), and ${t.place.path}:${t.place.line} already has one`, href: at(t.place.path, t.place.line) })),
  ];
  const rows: Card["rows"] = [
    { ask: "Will it merge?", answer: p.state !== "open" ? `It's ${p.state}` : raw?.mergeable_state === "dirty" ? "Not yet: there's a conflict" : raw?.mergeable_state === "unknown" || !raw?.mergeable_state ? "GitHub is still checking. Ask again in a moment" : "No conflicts", tone: p.state !== "open" || !raw?.mergeable_state || raw.mergeable_state === "unknown" ? "so" : raw.mergeable_state === "dirty" ? "no" : "yes", lines: raw?.mergeable_state === "dirty" ? [{ text: `Bring ${raw.base.ref} into the branch and settle it there.` }] : [] },
    { ask: "What did it miss?", answer: near ? (missed.length ? `${missed.length} ${missed.length === 1 ? "place" : "places"} to check` : "Nothing we can see") : "The rest of the repo couldn't be read", tone: near ? (missed.length ? "no" : "yes") : "so", lines: missed.length ? missed.slice(0, 6) : near ? [{ text: `Looked through ${near.files} files for calls to what it changed. Found by name, so a call through a string can slip past.` }] : [] },
    { ask: "Has it been tried?", answer: p.earlier === null ? "GitHub wouldn't say" : done.length ? "Already fixed once" : tried.length ? `${tried.length} earlier ${tried.length === 1 ? "try" : "tries"}` : p.issues.length ? "No, this is the first" : "It names no issue", tone: done.length ? "no" : tried.length || !p.issues.length ? "so" : "yes", lines: [...done, ...tried].slice(0, 4).map((e) => ({ text: `#${e.number} for #${e.issue}, ${e.state}. Read why.`, href: e.url })) },
  ];
  if (sure.length) rows.push({ ask: "Anything left in by mistake?", answer: `${sure.length} ${sure.length === 1 ? "line" : "lines"}`, tone: "no", lines: sure.slice(0, 5).map((s) => ({ text: `${s.path}:${s.line}. ${s.say}`, href: at(s.path, s.line) })) });
  const jev = jevOf(k);
  if (mine && jev) {
    const look = await secondLook(jev, files, `${raw?.title ?? ""}\n${raw?.body ?? ""}`).catch((e: unknown) => (e instanceof Error ? e.message : "It didn't answer."));
    rows.push(typeof look === "string" ? { ask: "A second look", answer: "It didn't happen", tone: "so", lines: [{ text: look }] }
      : { ask: "What might a reviewer stop at?", answer: look.remarks.length ? `${look.remarks.length} ${look.remarks.length === 1 ? "thing" : "things"}, all guesses` : "Nothing stood out", tone: look.remarks.length ? "so" : "yes", lines: look.remarks.slice(0, 6).map((x) => ({ text: `${x.path}:${x.line}. ${x.say} ${Math.round(x.likely! * 100)}% likely.`, href: at(x.path, x.line) })) });
  }
  const askThem = questions(r);
  if (!mine && askThem.length) rows.push({ ask: "What would you ask them?", answer: `${askThem.length} fair ${askThem.length === 1 ? "question" : "questions"}`, tone: "so", lines: askThem.slice(0, 4).map((text) => ({ text })) });
  return { ok: true, card: { title: `#${number}`, rows, more: { text: mine ? "Explain it before they ask" : "See the whole check", href: `${SITE}/review?${new URLSearchParams({ pr: `https://github.com/${repo}/pull/${number}` })}` } } };
}

async function queue(repo: string, k: Kept): Promise<Reply> {
  const q = await readQueue(repo, (path) => githubApi(path, k.github)), yours = q.rows.filter((r) => YOURS.includes(r.pile));
  const NAME: Record<string, string> = { merge: "Approved, waiting", same: "Racing for one issue", done: "Its issue is closed", answered: "They answered you", unread: "Nobody has replied" };
  return { ok: true, queue: q, card: { title: `${q.total} open`, rows: YOURS.map((pile) => ({ pile, all: yours.filter((r) => r.pile === pile) })).filter((x) => x.all.length).map(({ pile, all }) => ({ ask: NAME[pile]!, answer: String(all.length), tone: "so" as const, lines: all.slice(0, 5).map((r) => ({ text: `#${r.number} ${r.title}`, href: r.url })) })), more: { text: "Sort the whole queue", href: `${SITE}/review?${new URLSearchParams({ project: repo })}` } } };
}

const why = (e: unknown, k: Kept): Reply => e instanceof GithubApiError
  ? e.status === 404 ? { ok: false, why: "GitHub has nothing public here." } : { ok: false, why: k.github ? "GitHub has had enough questions from your token for now. It resets within the hour." : "GitHub allows 60 lookups an hour without a token, and they're used up. A token with no permissions at all raises it to 5,000.", settings: !k.github }
  : { ok: false, why: e instanceof Error && e.name === "TimeoutError" ? "That took too long. Try again in a minute." : e instanceof Error ? e.message : "Something went wrong." };

chrome.runtime.onMessage.addListener((m: Ask, from, send) => {
  // Only our own script on a GitHub page may ask, and only about something shaped like a project.
  if (from.id !== chrome.runtime.id || !from.url?.startsWith("https://github.com/")) return;
  if (m.kind === "settings") { void chrome.runtime.openOptionsPage(); return; }
  if (!REPO.test(m.repo)) return;
  void kept().then((k) => (m.kind === "issue" ? issue(m.repo, m.number, k) : m.kind === "pull" ? pull(m.repo, m.number, m.mine, k) : queue(m.repo, k)).catch((e: unknown) => why(e, k))).then(send);
  return true;
});
chrome.action.onClicked.addListener(() => void chrome.runtime.openOptionsPage());
