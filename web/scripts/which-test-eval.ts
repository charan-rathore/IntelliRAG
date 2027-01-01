/**
 * Given only the file somebody is about to change, is the right test in the list?
 *   node --import tsx scripts/which-test-eval.ts <folder for the clones> [--save]
 * The truth is what the next change to that file really touched. Each change is judged on the ones before it.
 */
import { execFileSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { goesWith, LOOKS, type Changed, type PastChange } from "../src/lib/past-fixes";
import { isTest } from "../src/lib/pr-review";
import { suggestTestFile } from "../src/lib/rag/issue-scout";

const TUNED = ["pytest-dev/pytest", "vitejs/vite", "pallets/click", "sphinx-doc/sphinx", "scrapy/scrapy", "BurntSushi/ripgrep"];
const HELD = ["pandas-dev/pandas", "jupyterlab/jupyterlab", "eslint/eslint", "prettier/prettier", "celery/celery", "starship/starship"];
const CODE = /\.(?:pyx?|[cm]?[jt]sx?|vue|svelte|go|rs|rb|php|java|kt|swift|cs|c|cc|cpp|h|hpp)$/i, test = (p: string) => CODE.test(p) && (isTest(p) || /(?:^|\/)playground\//.test(p)), source = (p: string) => CODE.test(p) && !test(p);
const at = process.argv[2] ?? "/tmp/which-test", git = (dir: string, ...a: string[]) => execFileSync("git", ["-C", dir, ...a], { maxBuffer: 2 ** 30, encoding: "utf8" });
type Commit = { h: string; parents: string[]; files: Changed[] };
const STATUS: Record<string, string> = { A: "added", D: "removed", M: "modified", T: "modified" };
function log(dir: string, ...flags: string[]): Commit[] {
  const out: Commit[] = []; let c: Commit | null = null;
  for (const l of git(dir, "log", ...flags, "--name-status", "--no-renames", "--format=@%H|%P").split("\n")) {
    const m = /^@([0-9a-f]{40})\|([0-9a-f ]*)$/.exec(l);
    if (m) out.push(c = { h: m[1]!, parents: m[2]!.split(" ").filter(Boolean), files: [] });
    else if (c && l.includes("\t")) { const [s, f] = l.split("\t") as [string, string]; c.files.push({ filename: f, status: STATUS[s[0]!] ?? "modified" }); }
  }
  return out;
}
type Row = { repo: string; set: "tuned" | "held"; n: number; name: [number, number]; past: [number, number]; better: number; worse: number };
function run(repo: string, set: Row["set"]): Row {
  const dir = join(at, repo.replace("/", "_"));
  if (!existsSync(dir)) execFileSync("git", ["clone", "-q", "--bare", "--filter=blob:none", "--single-branch", "--depth", "5000", `https://github.com/${repo}`, dir]);
  // What landed on the main branch, oldest first, each as the whole pull request. And every commit on its own, as GitHub lists them.
  const landed = log(dir, "--first-parent", "-m", "-n", "6000").filter((c) => c.files.length).reverse(), every = new Map(log(dir).map((c) => [c.h, c]));
  const files = new Set<string>(), by = new Map<string, PastChange[]>(), seen = new Set<string>(), r: Row = { repo, set, n: 0, name: [0, 0], past: [0, 0], better: 0, worse: 0 };
  landed.forEach((c, i) => {
    const kept = c.files.filter((f) => f.status !== "removed").map((f) => f.filename), code = kept.filter(source), truth = kept.filter((p) => test(p) && files.has(p));
    if (i > landed.length * 0.6 && code.length >= 1 && code.length <= 3 && c.files.length <= 12 && truth.length) {
      const f = code[0]!, hit = (l: string[], k: number) => l.slice(0, k).some((p) => truth.includes(p)), named = suggestTestFile(f, [...files]), past = goesWith(f, (by.get(f) ?? []).slice(-LOOKS).reverse(), (p) => files.has(p), named).map((t) => t.path);
      const n1 = named ? [named] : [];
      r.n++; for (const [j, k] of [[0, 1], [1, 3]] as const) { r.name[j] += Number(hit(n1, k)); r.past[j] += Number(hit(past, k)); }
      const a = Number(hit(past, 1)) - Number(hit(n1, 1)); r.better += Number(a > 0); r.worse += Number(a < 0);
    }
    // Only now does this change join the past, with every commit it brought in.
    const todo = [c.h];
    while (todo.length) {
      const h = todo.pop()!, k = every.get(h); if (!k || seen.has(h)) continue;
      seen.add(h); if (k.parents.length < 2) for (const f of k.files) if (source(f.filename)) by.set(f.filename, [...(by.get(f.filename) ?? []), { sha: h, title: "", url: "", files: k.files }]);
      todo.push(...(h === c.h ? k.parents.slice(1) : k.parents));
    }
    for (const f of c.files) { if (f.status === "removed") files.delete(f.filename); else if (CODE.test(f.filename)) files.add(f.filename); }
  });
  return r;
}
const rows = [...TUNED.map((r) => run(r, "tuned")), ...HELD.map((r) => run(r, "held"))], pc = (x: number, n: number) => `${((100 * x) / n).toFixed(0)}%`;
const sum = (l: Row[]) => l.reduce((a, r) => ({ ...a, n: a.n + r.n, name: [a.name[0] + r.name[0], a.name[1] + r.name[1]], past: [a.past[0] + r.past[0], a.past[1] + r.past[1]], better: a.better + r.better, worse: a.worse + r.worse }), { repo: "all", set: l[0]!.set, n: 0, name: [0, 0], past: [0, 0], better: 0, worse: 0 } as Row);
const say = (r: Row) => console.log(`${r.repo.padEnd(24)} ${String(r.n).padStart(5)}  name ${pc(r.name[0], r.n).padStart(4)}  past ${pc(r.past[0], r.n).padStart(4)} first, ${pc(r.past[1], r.n).padStart(4)} in three   ${r.better} better ${r.worse} worse`);
rows.forEach(say); const tuned = sum(rows.filter((r) => r.set === "tuned")), held = sum(rows.filter((r) => r.set === "held"));
console.log("\nlooked at while building"); say(tuned); console.log("held back"); say(held);
if (process.argv.includes("--save")) writeFileSync(new URL("../../eval/which-test/results.json", import.meta.url), `${JSON.stringify({ looks: LOOKS, rows, tuned: { ...tuned, repo: undefined }, held: { ...held, repo: undefined } }, null, 1)}\n`);
