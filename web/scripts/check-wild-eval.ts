/**
 * Can "Check an answer" tell a true statement about a repository from one with a
 * single detail changed? On repositories nobody chose for it.
 *
 *   npx tsx scripts/check-wild-eval.ts --repos <folder of checkouts> [--misses] [--check]
 *
 * True statements are read out of each repository. Each false one is a true one
 * with one thing changed, and is kept only if the repository really doesn't say it.
 */
import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Proofreader } from "../src/lib/proofread";

const arg = (n: string) => process.argv[process.argv.indexOf(n) + 1];
const root = arg("--repos")!, EACH = 12;
let seed = 7;
const random = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const some = <T,>(all: T[], n = EACH) => { const left = [...all], out: T[] = []; while (left.length && out.length < n) out.push(left.splice(Math.floor(random() * left.length), 1)[0]!); return out; };

type Case = { kind: string; truth: boolean; text: string; said: string };
const DEFINES = /^[ \t]*(?:export\s+|public\s+|private\s+|static\s+|async\s+|pub(?:\([a-z]+\))?\s+)*(?:def|function|func|fn|class|struct|interface|trait|enum)\s+([A-Za-z_]\w{4,})/gm;
const CODE = /\.(?:tsx?|jsx?|py|rs|go|java|kt|swift|rb|php|cs|c|cc|cpp|h|scala)$/;

const tally = new Map<string, [right: number, all: number]>(), misses: string[] = [];
for (const name of readdirSync(root).sort()) {
  const repo = join(root, name);
  if (!existsSync(join(repo, ".git"))) continue;
  const files = execFileSync("git", ["-C", repo, "ls-files", "-z"], { maxBuffer: 1 << 28 }).toString().split("\0").filter((f) => f && existsSync(join(repo, f)) && lstatSync(join(repo, f)).isFile() && lstatSync(join(repo, f)).size < 4 << 20);
  const text = new Map(files.map((f) => [f, readFileSync(join(repo, f), "utf8")])), paths = new Set(files), names = new Set(files.map((f) => f.split("/").at(-1)!));
  const words = new Set<string>(); for (const t of text.values()) for (const w of t.match(/[A-Za-z_]\w+/g) ?? []) words.add(w);
  const cases: Case[] = [];
  const add = (kind: string, truth: boolean, said: string, line: string) => cases.push({ kind, truth, said, text: line });

  const code = files.filter((f) => CODE.test(f) && f.includes("/") && !/[^\w./-]/.test(f) && !/(?:^|\/)(?:dist|build|target|out|example|foo|your)/.test(f));
  for (const f of some(code)) {
    add("file", true, f, `The logic lives in \`${f}\`.`);
    const wrong = f.replace(/(\w+)(\.\w+)$/, "$1Manager$2");
    if (!names.has(wrong.split("/").at(-1)!)) add("file", false, wrong, `The logic lives in \`${wrong}\`.`);
    const lines = text.get(f)!.split("\n").length;
    add("line", true, `${f}:${Math.max(1, lines - 2)}`, `See \`${f}:${Math.max(1, lines - 2)}\`.`);
    add("line", false, `${f}:${lines + 40}`, `See \`${f}:${lines + 40}\`.`);
  }
  const defined = code.flatMap((f) => [...text.get(f)!.matchAll(DEFINES)].map((m) => [m[1]!, f] as const)).filter(([n]) => /[a-z][A-Z]|_/.test(n.replace(/^_+|_+$/g, "")));
  for (const [n, f] of some(defined)) {
    add("function", true, n, `Call \`${n}()\` first.`);
    const wrong = n.includes("_") ? `${n}_strict` : `${n}Strict`;
    if (!words.has(wrong)) add("function", false, wrong, `Call \`${wrong}()\` first.`);
    add("function in a file", true, `${n} in ${f}`, `\`${n}()\` in \`${f}\` does this.`);
    const other = some(code.filter((g) => g !== f && !new RegExp(`\\b${n}\\b`).test(text.get(g)!)), 1)[0];
    if (other) add("function in a file", false, `${n} in ${other}`, `\`${n}()\` in \`${other}\` does this.`);
  }
  const readme = files.find((f) => /^readme\.(?:md|rst|txt)$/i.test(f));
  if (readme) {
    const said = text.get(readme)!.replace(/```[\s\S]*?```/g, "\n").split(/\n\s*\n/).map((p) => p.replace(/\s+/g, " ").trim()).filter((p) => /^[A-Z][^<>|[\]`*_#!]{50,400}[.]$/.test(p));
    const prose = [...text].filter(([f]) => /\.(?:mdx?|rst|txt)$/.test(f)).map(([, t]) => t.toLowerCase().replace(/[^a-z0-9]/g, "")).join(" ");
    for (const p of some(said, 6)) {
      add("quote", true, p, `The README says:\n\n> ${p}\n`);
      const w = p.split(" "), i = Math.floor(w.length / 2), wrong = [...w.slice(0, i), "never", ...w.slice(i)].join(" ");
      if (!prose.includes(wrong.toLowerCase().replace(/[^a-z0-9]/g, ""))) add("quote", false, wrong, `The README says:\n\n> ${wrong}\n`);
    }
  }
  if (paths.has("package.json")) {
    let scripts: string[] = []; try { scripts = Object.keys((JSON.parse(text.get("package.json")!) as { scripts?: object }).scripts ?? {}); } catch { /* not ours to fix */ }
    for (const s of some(scripts.filter((x) => /^[\w:-]+$/.test(x)), 5)) { add("command", true, s, `Run \`npm run ${s}\`.`); add("command", false, `${s}-all-now`, `Run \`npm run ${s}-all-now\`.`); }
  }

  // One long answer, so the repository is read once.
  const answer = cases.map((c) => c.text).join("\n\n"), p = new Proofreader(answer);
  for (const f of files) if (p.wants(f, text.get(f)!.length)) p.look(f, text.get(f)!);
  const all = p.marks(answer);
  let from = 0;
  for (const c of cases) {
    const marks = all.filter((m) => m.at[0] >= from && m.at[0] < from + c.text.length), fooled = c.truth ? !(marks.length && marks.every((m) => m.verdict === "found")) : !(marks.length && marks.some((m) => m.verdict === "missing" || m.verdict === "elsewhere"));
    from += c.text.length + 2;
    const key = `${c.kind.padEnd(20)}${c.truth ? "true " : "false"}`, t = tally.get(key) ?? [0, 0];
    tally.set(key, [t[0] + (fooled ? 0 : 1), t[1] + 1]);
    if (fooled) misses.push(`${name} | ${key.replace(/\s+/g, " ")} | ${c.said.slice(0, 160)} | ${marks.map((m) => `${m.verdict}${"why" in m ? ` ${m.why}` : "place" in m ? ` ${m.place.path}` : ""}`).join("; ") || "nothing said"}`);
  }
}
let right = 0, all = 0;
for (const [k, [r, n]] of [...tally].sort()) { console.log(`${k}  ${String(r).padStart(4)}/${String(n).padEnd(4)} ${((100 * r) / n).toFixed(1)}%`); right += r; all += n; }
console.log(`${right}/${all} judged correctly.`);
if (process.argv.includes("--misses")) console.log(misses.join("\n"));
