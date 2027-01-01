/**
 * Does a project's own past say where the next fix goes? See eval/like-this/README.md.
 *   npx tsx scripts/like-this-eval.ts <swebench json> <folder of bare clones> [--write]
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fixedFiles, PAGES, READS, soundsLike, withPast, type Said } from "../src/lib/like-this";
import { leadsFromCode, locateFiles } from "../src/lib/rag/issue-scout";
import { repoDefinitions } from "../src/lib/rag/repo-definitions.server";

const AT: Record<string, [string, string]> = { sympy: ["sympy", "8dcb12a6cf500e8738d6729ab954a261758f49ca"], django: ["django", "e7fd69d051eaa67cb17f172a39b57253e9cb831a"], pytest: ["pytest-dev", "10ca84ffc56c2dd2d9dc4bd71b7b898e083500cd"], "scikit-learn": ["scikit-learn", "b90661d6a46aa3619d3eec94d5281f5888add501"], sphinx: ["sphinx-doc", "752d3285d250bbaf673cff25e83f03f247502021"], "requests": ["psf", "a0df2cbb10419037d11d04352b3175405ab52941"], "astropy": ["astropy", "c76af9ed6bb89bfba45b9f5bc1e635188278e2fa"], "xarray": ["pydata", "863e49066ca4d61c9adfe62aca3bf21b90e1af8c"], "matplotlib": ["matplotlib", "b7d05919865fc0c37a0164cf467d5d5513bd0ede"], "flask": ["pallets", "d8c37f43724cd9fb0870f77877b7c4c7e38a19e0"], "pylint": ["pylint-dev", "182cc539b8154c0710fcea7e522267e42eba8899"], "seaborn": ["mwaskom", "94621cef29f80282436d73e8d2c0aa76dab81273"] };
const CHOSEN_ON = ["sympy"], LOOKED_AT = ["django", "pytest", "scikit-learn", "sphinx"];
const [json, clones] = process.argv.slice(2), bugs = JSON.parse(readFileSync(json!, "utf8")) as Array<{ repo: string; problem_statement: string; golden_patch: string }>;
const git = (k: string, ...a: string[]) => execFileSync("git", ["-C", `${clones}/${k}.git`, ...a], { maxBuffer: 1e9, encoding: "utf8" });
const READ = [5, READS, 12], LOOK = [300, PAGES * 100, 2000], rows: Record<string, unknown>[] = [];
for (const k in AT) {
  const [owner, sha] = AT[k]!, files = git(k, "ls-tree", "-r", "--name-only", sha).trim().split("\n"), have = new Set(files), code = await repoDefinitions(owner, k, sha);
  if (!code) throw new Error(`no archive for ${k}`);
  // What GitHub's list would hold that day, merges included and then dropped.
  const log = git(k, "log", "-2000", "--format=%x01%H%x02%p%x02%B", sha).split("\x01").slice(1).map((c) => { const [h, p, m] = c.split("\x02"); return { sha: h!, url: "", message: m!.trim().slice(0, 600), merge: p!.includes(" ") }; });
  const touched = new Map<string, string[]>(), of = (s: string) => touched.get(s) ?? (touched.set(s, fixedFiles(git(k, "diff-tree", "-r", "--no-commit-id", "--name-status", "--no-renames", s).trim().split("\n").filter(Boolean).map((l) => ({ status: l[0] === "D" ? "removed" : "modified", filename: l.split("\t")[1]! })))), touched.get(s)!);
  for (const b of bugs.filter((r) => r.repo.split("/")[1] === k)) {
    const gold = new Set([...b.golden_patch.matchAll(/^\+\+\+ b\/(.+)$/gm)].map((m) => m[1]!)), [title, ...rest] = b.problem_statement.split("\n"), issue = { title: title!, body: rest.join("\n") };
    const rank = (l: Array<{ path: string }>) => l.findIndex((x) => gold.has(x.path)), now = leadsFromCode(issue, locateFiles(issue, files), code), row: Record<string, unknown> = { repo: k, before: rank(now) };
    for (const look of LOOK) { const said: Said[] = log.slice(0, look).filter((c) => !c.merge), best = soundsLike(issue, said, 12); for (const read of READ) { const past = best.slice(0, read).map(({ said: c, score }) => ({ score, fix: { sha: c.sha, url: "", title: "", files: of(c.sha) } })).filter((p) => p.fix.files.length); row[`${look}/${read}`] = rank(withPast(now, past, (p) => have.has(p))); row[`${look}/${read} shown`] = past.slice(0, 3).findIndex((p) => p.fix.files.some((f) => gold.has(f))); } }
    rows.push(row);
  }
}
const tell = (set: typeof rows, key: string) => { const at = set.map((r) => r[key] as number); return { first: at.filter((i) => i === 0).length, top3: at.filter((i) => i >= 0 && i < 3).length, top5: at.filter((i) => i >= 0).length }; };
const out: Record<string, unknown> = {};
for (const [name, set] of [["SymPy, used to build it", rows.filter((r) => CHOSEN_ON.includes(r.repo as string))], ["four projects, looked at while choosing", rows.filter((r) => LOOKED_AT.includes(r.repo as string))], ["seven projects, run once at the end", rows.filter((r) => ![...CHOSEN_ON, ...LOOKED_AT].includes(r.repo as string))]] as const) {
  const t: Record<string, unknown> = { bugs: set.length, before: tell(set, "before") };
  for (const look of LOOK) for (const read of READ) { const key = `${look}/${read}`, pos = (v: number) => (v < 0 ? 9 : v); t[key] = { ...tell(set, key), better: set.filter((r) => pos(r[key] as number) < pos(r.before as number)).length, worse: set.filter((r) => pos(r[key] as number) > pos(r.before as number)).length, shown: set.filter((r) => (r[`${key} shown`] as number) >= 0).length }; }
  out[name] = t;
}
const ship = `${PAGES * 100}/${READS}`; out["per project, before and shipped"] = Object.fromEntries(Object.keys(AT).map((k) => [k, { before: tell(rows.filter((r) => r.repo === k), "before"), shipped: tell(rows.filter((r) => r.repo === k), ship) }]));
console.log(JSON.stringify(out, null, 1).replace(/\n {3,}/g, " ")); if (process.argv.includes("--write")) writeFileSync(new URL("../../eval/like-this/results.json", import.meta.url), JSON.stringify(out, null, 1) + "\n");
