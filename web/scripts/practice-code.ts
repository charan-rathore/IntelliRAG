/**
 * Pulls the code for /practice out of each project's own git history: the lines before the
 * fix, the fix as a diff, and the test that came with it.
 *
 *   npx tsx scripts/practice-code.ts <folder of clones named owner_repo>
 */
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { BUGS } from "../src/lib/practice/bugs";
import type { Code } from "../src/lib/practice/rows";

const root = process.argv[2];
if (!root) throw new Error("Where are the clones? Pass the folder.");
const out: Record<string, Code> = {};
for (const bug of BUGS) {
  const git = (...args: string[]) => execFileSync("git", ["-C", join(root, bug.repo.replace("/", "_")), ...args], { encoding: "utf8", maxBuffer: 1 << 28 });
  const diff = git("diff", "-U100000", `${bug.sha}^`, bug.sha, "--", bug.file).split("\n");
  const rows: Code["rows"] = [];
  let old = 0;
  for (const line of diff.slice(diff.findIndex((l) => l.startsWith("@@")) + 1)) {
    const sign = line[0] as " " | "-" | "+";
    if (sign !== "+") old += 1;
    if (old < bug.from || (sign !== "+" && old > bug.to) || old > bug.to) continue;
    rows.push([sign, line.slice(1).replace(/\t/g, "  ")]);
  }
  const test = git("show", `${bug.sha}:${bug.test.file}`).split("\n"), at = test.findIndex((l) => l.includes(bug.test.starts));
  if (at < 0) throw new Error(`${bug.id}: no test line has "${bug.test.starts}"`);
  const taken = test.slice(at, at + bug.test.lines).map((l) => l.replace(/\t/g, "  ")), pad = Math.min(...taken.filter((l) => l.trim()).map((l) => l.search(/\S/)));
  out[bug.id] = { date: git("show", "-s", "--format=%as", bug.sha).trim(), sha: git("rev-parse", bug.sha).trim(), rows, test: taken.map((l) => l.slice(pad)).join("\n") };
}
writeFileSync(new URL("../src/lib/practice/code.json", import.meta.url), `${JSON.stringify(out, null, 1)}\n`);
console.log(Object.entries(out).map(([id, c]) => `${id}: ${c.rows.length} lines`).join("\n"));
