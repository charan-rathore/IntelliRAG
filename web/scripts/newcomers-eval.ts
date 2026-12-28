/**
 * Asks the newcomers' page what viewers and forum posters really asked, and
 * counts what came back: the right answer, the right question among the ones
 * offered, a wrong answer, or nothing. Also that it leaves alone what isn't
 * ours, and never takes a question from an open repository.
 *
 *   npx tsx scripts/newcomers-eval.ts [--misses] [--check]
 */
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { answerStart } from "../src/lib/start/answer";
import { afterNothing, forNewcomers } from "../src/lib/start/start";

const here = resolve(import.meta.dirname, "../../eval"), misses = process.argv.includes("--misses");
type Set_ = { about: string; asked: Array<[question: string, answers: string]>; notOurs: string[] };
const sets = readdirSync(join(here, "newcomers")).filter((f) => f.endsWith(".json")).sort(), table: Record<string, object> = {};
let wrongRate = 0, rightRate = 1;
for (const file of sets) {
  const set = JSON.parse(readFileSync(join(here, "newcomers", file), "utf8")) as Set_, n = { right: 0, offered: 0, wrong: 0, nothing: 0 };
  for (const [q, answers] of set.asked) {
    const ok = answers.split("|"), a = answerStart(q), has = (ids: Array<{ id: string }>) => ids.some((g) => ok.includes(g.id));
    const got = a.kind === "none" ? "nothing" : a.kind === "org" ? (ok.includes("choose") || has(a.also) ? "right" : "wrong") : a.kind === "which" ? (has(a.also) ? "offered" : "nothing") : ok.includes(a.guide.id) ? "right" : has(a.also) ? "offered" : "wrong";
    n[got]++; if (misses && got !== "right") console.log(`${file} ${got}: ${q.slice(0, 110)}  [wanted ${answers}]`);
  }
  const taken = set.notOurs.filter((q) => { const a = answerStart(q); return a.kind === "guide" || a.kind === "org"; });
  if (misses) for (const q of taken) console.log(`${file} not ours, answered: ${q.slice(0, 110)}`);
  table[file.replace(".json", "")] = { asked: set.asked.length, ...n, "not ours": set.notOurs.length, "answered anyway": taken.length };
  wrongRate = Math.max(wrongRate, n.wrong / set.asked.length); rightRate = Math.min(rightRate, (n.right + n.offered) / set.asked.length);
}
console.table(table);

/** Questions about repositories, from the other evaluations. */
const repo = new Set<string>(), walk = (x: unknown): void => { if (Array.isArray(x)) x.forEach(walk); else if (x && typeof x === "object") for (const [k, v] of Object.entries(x)) { if (typeof v === "string" && /^(?:q|question|query|title|asked|text)$/i.test(k) && v.length < 200) repo.add(v); else walk(v); } };
for (const d of ["real-questions", "wild-repos", "conversations", "refusals", "plain-search", "learning"]) for (const f of readdirSync(join(here, d))) if (f.endsWith(".json")) walk(JSON.parse(readFileSync(join(here, d, f), "utf8")));
const stolen = [...repo].filter(forNewcomers), offered = [...repo].filter((q) => !forNewcomers(q) && afterNothing(q));
// Asked on the home page, where a repository is open: straight to the guide, offered it if the repository has nothing, or neither.
const real = sets.flatMap((f) => (JSON.parse(readFileSync(join(here, "newcomers", f), "utf8")) as Set_).asked.map(([q]) => q)), sent = real.filter(forNewcomers), after = real.filter((q) => !forNewcomers(q) && afterNothing(q));
console.log(`From the home page: of ${real.length} newcomers' questions, ${sent.length} go to the guide, ${after.length} are offered it once the repository has nothing, ${real.length - sent.length - after.length} get neither.`);
console.log(`${repo.size} questions about a repository, ${stolen.length} taken from it, ${offered.length} would see the guide offered if the repository had nothing.`); if (misses) stolen.forEach((q) => console.log(`  ${q}`));
if (process.argv.includes("--check") && (stolen.length || rightRate < 0.75 || wrongRate > 0.15)) { console.error("The newcomers' answers got worse."); process.exit(1); }
