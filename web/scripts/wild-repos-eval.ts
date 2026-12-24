/**
 * /ask on repos nobody chose: the same reading and answering the page does,
 * over checkouts instead of GitHub.
 *
 *   npx tsx scripts/wild-repos-eval.ts --repos <folder> [--clone] [--write] [--misses]
 *
 * --clone fetches the 35 repos at the commits in the dataset first (about 1.3 GB).
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { askRepo, readRepo } from "../src/lib/ask-repo";

type Case = { repo: string; commit: string; group: string; facts: Record<string, string | null>; strangers: Array<{ question: string }> };
const has = (f: string) => process.argv.includes(f), home = resolve(import.meta.dirname, "../../eval/wild-repos"), folder = has("--repos") ? resolve(process.argv[process.argv.indexOf("--repos") + 1]!) : "";
if (!folder) throw new Error("Say where the checkouts are: --repos <folder> (add --clone to fetch them)");
const data = JSON.parse(readFileSync(join(home, "dataset.json"), "utf8")) as { questions: Record<string, string>; repos: Case[] };
const dir = (repo: string) => join(folder, repo.replace("/", "__")), git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, maxBuffer: 2e8, encoding: "utf8" });
if (has("--clone")) for (const { repo, commit } of data.repos) {
  if (existsSync(dir(repo))) continue;
  mkdirSync(dir(repo), { recursive: true });
  for (const args of [["init", "-q"], ["remote", "add", "origin", `https://github.com/${repo}`], ["fetch", "-q", "--depth", "1", "--filter=blob:limit=1500k", "origin", commit], ["checkout", "-q", "FETCH_HEAD"]]) git(dir(repo), ...args);
}
globalThis.fetch = (async (url: string) => {
  const tree = /api\.github\.com\/repos\/([^/]+\/[^/]+)\/git\/trees/.exec(url)?.[1];
  if (tree) return Response.json({ tree: git(dir(tree), "ls-tree", "-r", "-l", "HEAD").trim().split("\n").map((l) => { const [about, path] = l.split("\t"), [, type, , size] = about!.split(/\s+/); return { path, type, size: Number(size) || 0 }; }) });
  const raw = /raw\.githubusercontent\.com\/([^/]+\/[^/]+)\/HEAD\/(.+)$/.exec(url), file = raw && join(dir(raw[1]!), decodeURIComponent(raw[2]!));
  try { return file && existsSync(file) ? new Response(readFileSync(file)) : new Response("", { status: 404 }); } catch { return new Response("", { status: 404 }); }
}) as typeof fetch;

const blank = () => ({ asked: 0, right: 0, honestNo: 0, missed: 0, wrong: 0 }), groups: Record<string, ReturnType<typeof blank>> = {}, strangers = { asked: 0, answer: 0, closest: 0, no: 0 };
for (const c of data.repos) {
  if (!existsSync(dir(c.repo))) { console.log(`not checked out: ${c.repo}`); continue; }
  const lib = await readRepo(c.repo), g = (groups[c.group] ??= blank());
  for (const [key, question] of Object.entries(data.questions)) {
    const a = askRepo(lib, question), want = c.facts[key] ?? null, said = key === "g" ? (a.quotes[0]?.text.split(",")[0] ?? "") : `${a.quotes.map((q) => q.text).join("\n")}\n${a.note ?? ""}`;
    const got = a.outcome === "found" ? (want !== null && new RegExp(want, key === "g" ? "" : "i").test(said) ? "right" : "wrong") : want === null ? "honestNo" : "missed";
    g.asked++; g[got]++;
    if (has("--misses") && (got === "wrong" || got === "missed")) console.log(`${got}: ${c.repo}, ${question} ${a.quotes[0]?.text.slice(0, 80) ?? ""}`);
  }
  for (const { question } of c.strangers) { strangers.asked++; const o = askRepo(lib, question).outcome; strangers[o === "found" ? "answer" : o === "close" ? "closest" : "no"]++; }
}
console.table(groups); console.log("strangers' questions", strangers);
if (has("--write")) writeFileSync(join(home, "results.json"), `${JSON.stringify({ facts: groups, strangers }, null, 1)}\n`);
