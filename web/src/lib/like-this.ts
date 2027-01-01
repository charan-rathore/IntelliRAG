/**
 * Past fixes that sound like this issue, and the files they changed.
 * A report in a user's words often shares none of them with the code, but
 * somebody has usually fixed a neighbour before and said so in the commit.
 * Measured on 300 real bugs (eval/like-this): a small help, and an example to copy. No AI is involved.
 */
import { isCodePath, isTestPath, type FileLead } from "./rag/issue-scout";
import type { Changed } from "./past-fixes";

export type Said = { sha: string; url: string; message: string };
export type LikeThis = { sha: string; title: string; url: string; files: string[] };
export type Alike = { /** Commit messages read. */ read: number; fixes: LikeThis[]; leads: FileLead[] };
type Ask = <T>(path: string) => Promise<T>;
type Keep = <T>(key: string, get: () => Promise<T>) => Promise<T>;

/** Six pages of a hundred messages, kept for the next issue, then the files of eight commits. */
export const PAGES = 6, READS = 8;
/** A change wider than this says little about any one file in it. */
const WIDE = 10;
const COMMON = new Set("the and for that this with are was not when from but you can should does has have using use used would which there just will after before example code issue bug fix fixes fixed error test tests version python expected actual behavior behaviour result results file line lib packages traceback most recent call last none true false self return import def class get set add added remove removed update merge pull request signed off author".split(" "));
const words = (text: string) => (text.match(/[A-Za-z_]\w{2,}/g) ?? []).flatMap((w) => [...new Set([w, ...w.split(/_|(?<=[a-z])(?=[A-Z])/)])]).map((w) => w.toLowerCase()).filter((w) => w.length > 2 && !COMMON.has(w));
const count = (list: string[]) => { const m = new Map<string, number>(); for (const w of list) m.set(w, (m.get(w) ?? 0) + 1); return m; };
/** A bot's message names every package there is. */
const ROUTINE = /^(?:merge\b|bump\b|revert\b|release\b|v?\d+\.\d+|(?:build|chore|ci)\b.*(?:deps|bump|release)|\[pre-commit)/i;

/** The commits whose message shares the most telling words with the report, best first (BM25, the title counted three times). */
export function soundsLike(issue: { title: string; body?: string | null }, said: Said[], top = READS): Array<{ said: Said; score: number }> {
  const title = words(issue.title), ask = count([...title, ...title, ...title, ...words(issue.body ?? "").slice(0, 400)]);
  const docs = said.filter((c) => !ROUTINE.test(c.message)).map((c) => ({ said: c, has: count(words(c.message.slice(0, 600))) })), sizes = docs.map((d) => [...d.has.values()].reduce((a, b) => a + b, 0));
  const usual = sizes.reduce((a, b) => a + b, 0) / (docs.length || 1) || 1, seen = new Map<string, number>();
  for (const d of docs) for (const w of d.has.keys()) if (ask.has(w)) seen.set(w, (seen.get(w) ?? 0) + 1);
  return docs.map((d, i) => {
    let score = 0;
    for (const [w, n] of ask) { const t = d.has.get(w); if (!t) continue; const df = seen.get(w)!; score += Math.sqrt(Math.min(n, 3)) * Math.log(1 + (docs.length - df + 0.5) / (df + 0.5)) * t * 2.2 / (t + 1.2 * (0.25 + 0.75 * sizes[i]! / usual)); }
    return { said: d.said, score };
  }).filter((d) => d.score > 0).sort((a, b) => b.score - a.score).slice(0, top);
}

/** The leads with their weakest swapped for files those fixes changed. What the report itself points at stays where it is. */
export function withPast(leads: FileLead[], past: Array<{ fix: LikeThis; score: number }>, known: (path: string) => boolean = () => true, limit = 5): FileLead[] {
  const votes = new Map<string, { score: number; times: number; title: string }>();
  for (const { fix, score } of past) for (const path of fix.files) {
    if (!known(path)) continue;
    const v = votes.get(path) ?? { score: 0, times: 0, title: fix.title };
    v.score += score / Math.sqrt(fix.files.length); v.times++; votes.set(path, v);
  }
  const strong = leads.filter((l) => l.strength !== "lexical"), held = new Set(strong.map((l) => l.path));
  const learned = [...votes].filter(([p]) => !held.has(p)).sort((a, b) => b[1].score - a[1].score || (a[0] < b[0] ? -1 : 1))
    .map(([path, v]): FileLead => ({ path, strength: "past", why: v.times > 1 ? `${v.times} past changes that sound like this one touched it` : `a past change that sounds like this one touched it` }));
  const rest = leads.filter((l) => l.strength === "lexical" && !votes.has(l.path));
  return [...strong, ...learned, ...rest].slice(0, limit);
}

export const fixedFiles = (files: Changed[]) => { const code = files.filter((f) => f.status !== "removed" && isCodePath(f.filename) && !isTestPath(f.filename)).map((f) => f.filename); return code.length <= WIDE ? code : []; };

/** `list` may hold a page of messages for a while, `keep` a commit's files for good. `there` says whether a file still has its old address. */
export async function likeThis(repo: string, number: number, leads: FileLead[], ask: Ask, { list = (_k, get) => get(), keep = (_k, get) => get(), there = async () => true }: { list?: Keep; keep?: Keep; there?: (path: string) => Promise<boolean> } = {}): Promise<Alike> {
  type Row = { sha: string; html_url: string; parents?: unknown[]; commit: { message: string } };
  const page = (i: number) => list(`${repo}#said${i}`, async () => (await ask<Row[]>(`/repos/${repo}/commits?per_page=100&page=${i + 1}`)).map((c) => ({ sha: c.sha, url: c.html_url, message: (c.parents?.length ?? 1) < 2 ? c.commit.message.slice(0, 600) : "" })));
  const [issue, first] = await Promise.all([ask<{ title: string; body?: string | null }>(`/repos/${repo}/issues/${number}`), page(0)]);
  // A young project ends on its first page, and there's no need to ask for five empty ones.
  const said = [first, ...(first.length < 100 ? [] : await Promise.all(Array.from({ length: PAGES - 1 }, (_, i) => page(i + 1))))].flat().filter((c) => c.message);
  const read = await Promise.all(soundsLike(issue, said).map(async ({ said: c, score }) => ({ score, fix: { sha: c.sha, url: c.url, title: c.message.split("\n")[0]!.slice(0, 160), files: fixedFiles(await keep(`${repo}@files@${c.sha}`, async () => ((await ask<{ files?: Changed[] }>(`/repos/${repo}/commits/${c.sha}`)).files ?? []).map(({ filename, status }) => ({ filename, ...(status && { status }) })))) } })));
  const past = read.filter((r) => r.fix.files.length), wanted = withPast(leads, past, undefined, 12).filter((l) => l.strength === "past").map((l) => l.path);
  const here = new Set((await Promise.all(wanted.map(async (p) => ((await there(p).catch(() => false)) ? p : "")))).filter(Boolean));
  return { read: said.length, fixes: past.slice(0, 3).map((p) => p.fix), leads: withPast(leads, past, (p) => here.has(p)) };
}

type Plan = { leads: FileLead[]; namedTest: string | null; guide: Array<{ title: string; detail: string }> };
/** The plan with those leads, and with no test named after a file that is no longer first. */
export function withLeads<P extends Plan>(pick: P, leads: FileLead[]): P {
  const first = leads[0]?.path, moved = first !== pick.leads[0]?.path, was = moved && first ? pick.namedTest : null;
  return { ...pick, leads, namedTest: moved ? null : pick.namedTest, guide: pick.guide.map((g) => g.title === "Where to look" ? { ...g, detail: leads.map((l) => `\`${l.path}\`: ${l.why}`).join("\n") } : was ? { ...g, detail: g.detail.replaceAll(`to \`${was}\``, `next to the tests for \`${first}\``) } : g) };
}
