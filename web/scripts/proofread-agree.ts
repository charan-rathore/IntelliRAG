/**
 * Do the website and the command-line tool put the same marks on real answers?
 *
 *   npx tsx scripts/proofread-agree.ts <folder of checkouts named owner_repo>
 */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, lstatSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Proofreader, type Mark } from "../src/lib/proofread";

const root = process.argv[2]!, tool = new URL("../../crates/proofread/", import.meta.url).pathname, GUIDES = ["README.md", "CONTRIBUTING.md", ".github/CONTRIBUTING.md", "AGENTS.md"];
const plain = (m: Mark) => `${m.text} → ${m.verdict} ${"place" in m ? `${m.place.path}:${m.place.line ?? ""}` : "closest" in m ? m.closest ?? "" : ""}`.trim();
let same = 0; const differ: string[] = [];
for (const name of readdirSync(root).sort()) {
  const repo = join(root, name);
  if (!existsSync(join(repo, ".git"))) continue;
  const files = execFileSync("git", ["-C", repo, "ls-files"], { maxBuffer: 1 << 28 }).toString().trim().split("\n").filter((f) => existsSync(join(repo, f)) && lstatSync(join(repo, f)).isFile());
  for (const answer of [`${tool}eval/from-memory/${name}.md`, ...GUIDES.map((g) => join(repo, g))].filter((f) => existsSync(f))) {
    const own = answer.startsWith(repo) ? answer.slice(repo.length + 1) : null, text = readFileSync(answer, "utf8"), p = new Proofreader(text), from = performance.now();
    for (const f of files) { const size = lstatSync(join(repo, f)).size; if (p.wants(f, size) && f !== own) p.look(f, readFileSync(join(repo, f), "utf8")); }
    const ours = p.marks(text).map(plain), took = performance.now() - from;
    const out = spawnSync(`${tool}target/release/proofread`, [answer, "--repo", repo, "--json"], { maxBuffer: 1 << 28 }).stdout.toString();
    const theirs = ((JSON.parse(out) as Array<{ report: { marks: Mark[] } }>)[0]!.report.marks).map(plain);
    const left = [...theirs]; let hits = 0;
    for (const m of ours) { const i = left.indexOf(m); if (i >= 0) { left.splice(i, 1); hits++; } else differ.push(`${name} site: ${m}`); }
    same += hits; differ.push(...left.map((m) => `${name} tool: ${m}`));
    console.log(`${name} ${own ?? "from memory"}: ${hits} the same, ${took.toFixed(0)} ms`);
  }
}
console.log(`${same} marks the same, ${differ.length} not`, ...differ.map((d) => `\n  ${d}`));
