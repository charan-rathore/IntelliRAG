/**
 * Twenty-four repositories nobody here has seen, drawn again every day.
 *
 *   GITHUB_TOKEN=... npx tsx scripts/fresh-eval.ts [--date 2026-12-29] [--repos a/b,c/d] [--out file.json]
 *
 * A fixed test set gets learned. This one can't be: the date picks it. Nobody
 * labels it either. GitHub knows each repo's licence and language, so those
 * answers can be marked, and the rest is held to rules that need no key: a
 * quote is on the line it names, the same question gets the same answer, and
 * an answer whose passage is cut out of the docs stops being sure.
 * A broken rule fails the run. Accuracy is recorded, and judged over weeks.
 */
import { writeFileSync } from "node:fs";
import { asMarkdown, askRepo, readRepo, type Answer, type Library } from "../src/lib/ask-repo";
import { bones } from "../src/lib/landing-ask";
import { languages } from "../src/lib/project-facts";

const arg = (f: string) => (process.argv.includes(f) ? process.argv[process.argv.indexOf(f) + 1] : undefined), date = arg("--date") ?? new Date().toISOString().slice(0, 10), token = process.env.GITHUB_TOKEN;
const plain = globalThis.fetch;
globalThis.fetch = ((url: string, init?: RequestInit) => plain(url, String(url).startsWith("https://api.github.com/") && token ? { ...init, headers: { ...init?.headers, Authorization: `Bearer ${token}` } } : init)) as typeof fetch;
const api = async <T>(path: string): Promise<T | null> => { for (let i = 0; i < 3; i++) { const r = await fetch(`https://api.github.com/${path}`); if (r.ok) return (await r.json()) as T; if (r.status !== 403 && r.status !== 429) return null; await new Promise((s) => setTimeout(s, 20_000)); } return null; };
/** The same draw for the same date, on any machine. */
const dice = (seed: string) => { let h = 2166136261; for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return ((h >>> 0) % 100_000) / 100_000; };

type Repo = { full_name: string; language: string | null; license: { spdx_id: string } | null; stargazers_count: number };
const LANGUAGES = ["Python", "TypeScript", "Go", "Rust", "Java", "C++", "JavaScript", "Ruby"], BANDS = ["50..300", "300..2000", ">2000"];
async function draw(): Promise<Repo[]> {
  const named = arg("--repos"); if (named) return (await Promise.all(named.split(",").map((r) => api<Repo>(`repos/${r}`)))).filter((r): r is Repo => !!r);
  const since = new Date(Date.parse(date) - 120 * 864e5).toISOString().slice(0, 10), out: Repo[] = [];
  for (const l of LANGUAGES) for (const b of BANDS) {
    const key = `${date} ${l} ${b}`, q = encodeURIComponent(`language:${l} stars:${b} pushed:>${since} archived:false size:<200000`), got = await api<{ items: Repo[] }>(`search/repositories?q=${q}&sort=updated&per_page=30&page=${1 + Math.floor(dice(key) * 20)}`), fresh = got?.items.filter((r) => !out.some((o) => o.full_name === r.full_name)) ?? [];
    if (fresh.length) out.push(fresh[Math.floor(dice(`${key} pick`) * fresh.length)]!);
    if (token) await new Promise((s) => setTimeout(s, 2100));
  }
  return out;
}

const QUESTIONS = ["How do I install it?", "How do I run the tests?", "How do I build it from source?", "What license is it under?", "What language is it written in?", "What are its dependencies?", "What does it do?", "How do I contribute?", "Which version of the language do I need?", "How do I report a bug?"];
const FAMILY: Record<string, RegExp> = { MIT: /\bMIT\b/i, "Apache-2.0": /apache/i, "GPL-3.0": /\bGPL|General Public/i, "GPL-2.0": /\bGPL|General Public/i, "AGPL-3.0": /AGPL|Affero/i, "LGPL-3.0": /LGPL|Lesser/i, "LGPL-2.1": /LGPL|Lesser/i, "BSD-3-Clause": /BSD|Redistribution/i, "BSD-2-Clause": /BSD|Redistribution/i, "MPL-2.0": /MPL|Mozilla/i, ISC: /\bISC\b/i, Unlicense: /unlicense|public domain/i };
const said = (a: Answer) => `${a.quotes.map((q) => q.text).join("\n")}\n${a.note ?? ""}`, same = (a: Answer, b: Answer) => a.outcome === b.outcome && a.path === b.path && a.lines.join() === b.lines.join();
const onItsLine = (lib: Library, a: Answer) => { const doc = [...lib.docs, ...(lib.project?.files ?? [])].find((d) => d.path === a.path); if (!doc) return a.path === null; const lines = asMarkdown(doc.path, doc.text).split("\n"), shown = bones(a.lines.map((n) => lines[n - 1]).join(" ")), raw = bones(a.lines.map((n) => doc.text.split("\n")[n - 1]).join(" ")); return a.quotes.some((q) => { const w = bones(q.text).slice(0, 28); return shown.includes(w) || raw.includes(w); }); };
const without = (lib: Library, a: Answer): Library => { const gone = a.quotes.map((q) => bones(q.text)).filter((q) => q.length > 8), cut = (t: string) => t.split(/\n{2,}/).filter((p) => { const here = bones(p); return !gone.some((g) => here.includes(g) || (here.length > 24 && g.includes(here))); }).join("\n\n"); return { ...lib, docs: lib.docs.map((d) => ({ ...d, text: cut(d.text) })) }; };

/** Both counts side by side, so a disagreement can be judged without opening the repo. */
const shares = (by: Array<[string, number]>) => by.slice(0, 4).map(([name, share]) => `${name} ${Math.round(share * 100)}%`).join(", ") || "nothing";
async function counts(repo: string, lib: Library): Promise<string> {
  const theirs = Object.entries((await api<Record<string, number>>(`repos/${repo}/languages`)) ?? {}), all = theirs.reduce((n, [, size]) => n + size, 0) || 1, tree = lib.project?.tree ?? [], ours = languages(tree);
  return `GitHub counts ${shares(theirs.map(([name, size]) => [name, size / all]))}. We count ${shares(ours.shares.map((s) => [s.name, s.share]))} in ${ours.files} of ${tree.length} files${tree.some((f) => f.path === ".gitmodules") ? ", and it has submodules" : ""}${lib.project?.partial ? ", and its list of files was cut short" : ""}`;
}

type Tally = { right: number; of: number };
const tally: Record<string, Tally> = {}, broke: string[] = [], notes: string[] = [], mark = (what: string, right: boolean) => { const t = (tally[what] ??= { right: 0, of: 0 }); t.of++; if (right) t.right++; };
const repos = await draw(), reading: number[] = [], answering: number[] = [];
for (const r of repos) {
  const t0 = performance.now(); let lib: Library;
  try { lib = await readRepo(r.full_name); } catch (e) { mark("Could be read", false); notes.push(`${r.full_name}: couldn't be read (${e instanceof Error ? e.message : e})`); continue; }
  mark("Could be read", true); reading.push(performance.now() - t0);
  for (const q of QUESTIONS) {
    let a: Answer; const t1 = performance.now();
    try { a = askRepo(lib, q); } catch (e) { broke.push(`${r.full_name}: "${q}" threw ${e instanceof Error ? e.message : e}`); continue; }
    answering.push(performance.now() - t1);
    if (a.outcome === "found" && a.path && a.quotes.length && a.lines.length && !a.note) { const ok = onItsLine(lib, a); mark("Quote is on the line it names", ok); if (!ok) broke.push(`${r.full_name}: "${q}" says ${a.path}:${a.lines[0]}, and that line doesn't hold "${a.quotes[0]!.text.slice(0, 70)}"`); }
    for (const other of [q.toLowerCase(), `hey, ${q[0]!.toLowerCase()}${q.slice(1)} thanks!`]) { const ok = same(a, askRepo(lib, other)); mark("Same answer when reworded", ok); if (!ok) broke.push(`${r.full_name}: "${other}" isn't answered like "${q}"`); }
    if (/license/.test(q) && r.license && FAMILY[r.license.spdx_id]) { const ok = a.outcome === "found" && FAMILY[r.license.spdx_id]!.test(said(a)); mark("Licence agrees with GitHub", ok); if (!ok) notes.push(`${r.full_name}: GitHub says ${r.license.spdx_id}, we said "${said(a).trim().slice(0, 90) || "no"}"`); }
    if (/language is it/.test(q) && r.language) { const first = (a.quotes[0]?.text.split(",")[0] ?? "") + (a.note ?? ""), ok = first.toLowerCase().includes(r.language.toLowerCase()); mark("Language agrees with GitHub", ok); if (!ok) notes.push(`${r.full_name}: GitHub says ${r.language}, we said "${first.slice(0, 60) || "no"}". ${await counts(r.full_name, lib)}`); }
    if (/^How do I/.test(q) && a.outcome === "found" && !a.note) { const c = askRepo(without(lib, a), q), ok = c.outcome !== "found" || !same(c, a); mark("Doesn't repeat an answer that was cut out", ok); if (!ok) notes.push(`${r.full_name}: "${q}" says "${a.quotes[0]!.text.slice(0, 60)}" (${a.path}:${a.lines[0]}), and once that is cut "${c.quotes[0]!.text.slice(0, 60)}" on the same line${a.quotes.every((x) => bones(x.text).length <= 8) ? ", but a quote this short is never cut, so this says nothing about the answer" : ""}`); }
  }
}
const mid = (l: number[], p: number) => Math.round([...l].sort((a, b) => a - b)[Math.floor((l.length - 1) * p)] ?? 0), result = { date, repos: repos.map((r) => r.full_name), tally, readMs: { half: mid(reading, 0.5), slowest: mid(reading, 1) }, answerMs: { half: mid(answering, 0.5), p95: mid(answering, 0.95) }, broke, notes };
const page = `## ${repos.length} new repositories, ${date}\n\n| | |\n| --- | ---: |\n${Object.entries(tally).map(([k, v]) => `| ${k} | ${v.right} of ${v.of} |`).join("\n")}\n| Reading a repo | ${(result.readMs.half / 1000).toFixed(1)} s, slowest ${(result.readMs.slowest / 1000).toFixed(1)} s |\n| Answering | ${result.answerMs.half} ms, one in twenty over ${result.answerMs.p95} ms |\n\n${broke.length ? `**Rules broken**\n\n${broke.slice(0, 30).map((b) => `- ${b}`).join("\n")}\n\n` : ""}${notes.length ? `**To look at**\n\n${notes.slice(0, 30).map((b) => `- ${b}`).join("\n")}\n` : ""}`;
console.log(page); if (arg("--out")) writeFileSync(arg("--out")!, `${JSON.stringify(result)}\n`);
if (!repos.length) { console.error("GitHub gave no repositories, so nothing was measured."); process.exitCode = 1; }
if (broke.length) process.exitCode = 1;
