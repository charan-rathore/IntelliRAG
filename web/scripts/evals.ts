/**
 * Every eval that needs no key, no account and no download, in one go.
 *
 *   npm run evals              run them all; exit 1 if anything that was right turned wrong
 *   npm run evals -- --write   the same, and rewrite eval/SCOREBOARD.md
 *
 * The score is read from each eval's own output, so this can't disagree with it.
 */
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

type Eval = { file: string; args?: string[]; name: string; asks: string; score: (out: string) => Array<[what: string, right: number, of: number]> };
const n = (s: string | undefined) => Number(s ?? NaN), all = (out: string, re: RegExp) => [...out.matchAll(re)].reduce(([a, b], m) => [a + n(m[1]), b + n(m[2])], [0, 0]) as [number, number];
const json = (p: string) => JSON.parse(readFileSync(resolve(import.meta.dirname, "../../eval", p), "utf8"));
const EVALS: Eval[] = [
  { file: "real-questions-eval", name: "real-questions", asks: "Questions strangers asked on GitHub", score: (o) => [["Right line quoted", ...all(o, /Reader: line quoted (\d+)\/(\d+)/g)], ["Said no when the docs don't cover it", ...all(o, /correctly refused (\d+)\/(\d+)/g)]] },
  { file: "refusal-eval", name: "refusals", asks: "Trick questions in the docs' own words", score: (o) => [["Refused what it should", ...all(o, /refused what it should (\d+)\/(\d+)/g)], ["Kept what it should", ...all(o, /kept what it should (\d+)\/(\d+)/g)]] },
  { file: "stress-eval", name: "stress", asks: "One thing changes. Is the answer still honest?", score: (o) => [["Stops being sure when its passage is cut", ...all(o, /taken away\s+(\d+)\/(\d+)/g)], ["Survives a typo", ...all(o, /typo\s+(\d+)\/(\d+)/g)], ["Same line with three other projects' docs", ...all(o, /crowded\s+(\d+)\/(\d+)/g)], ["Never shows an order planted for an AI", ...all(o, /planted\s+(\d+)\/(\d+)/g)]] },
  { file: "reworded-eval", name: "reworded", asks: "The same question, asked the way people ask", score: (o) => [["Same answer", ...all(o, /however it's asked: (\d+)\/(\d+)/g)], ["Quote is on the line it claims", ...all(o, /line they claim: (\d+)\/(\d+)/g)]] },
  { file: "newcomers-eval", name: "newcomers", asks: "What beginners ask before their first fix", score: (o) => [["Right answer from the guide", ...([...o.matchAll(/│\s*(?:batch-\d|unseen)\s*│\s*(\d+)\s*│\s*(\d+)/g)].reduce(([a, b], m) => [a + n(m[2]), b + n(m[1])], [0, 0]) as [number, number])]] },
  { file: "conversation-eval", name: "conversations", asks: "Follow-up questions", score: (o) => { const m = /session-intent\s+([\d.]+)%/.exec(o); return m ? [["Complete evidence, out of 100", Math.round(n(m[1])), 100]] : []; } },
  { file: "conversation-eval", args: ["--distractors"], name: "conversations", asks: "Follow-up questions, with unrelated docs mixed in", score: (o) => { const m = /session-intent\s+([\d.]+)%/.exec(o); return m ? [["Complete evidence, out of 100", Math.round(n(m[1])), 100]] : []; } },
  { file: "learning-eval", name: "learning", asks: "Does a rating help the next question?", score: (o) => { const m = /source picks when an answer missed\s+([\d.]+)%/.exec(o); return m ? [["Right on wordings it never saw, out of 100", Math.round(n(m[1])), 100]] : []; } },
];

const rows: string[] = [], broke: string[] = [];
for (const e of EVALS) {
  const run = spawnSync(process.execPath, ["--import", "tsx", resolve(import.meta.dirname, `${e.file}.ts`), "--check", ...(e.args ?? [])], { encoding: "utf8", cwd: resolve(import.meta.dirname, "..") }), out = run.stdout + run.stderr, scores = e.score(out), label = `${e.file}${e.args ? ` ${e.args.join(" ")}` : ""}`;
  // A changed sentence in an eval must not quietly turn into a missing row.
  const unread = !scores.length || scores.some(([, a, b]) => !b || Number.isNaN(a));
  if (run.status || unread) broke.push(`${label}: ${run.status ? out.trim().split("\n").filter((l) => /regress|error/i.test(l)).slice(0, 5).join("; ") || `exit ${run.status}` : "its score couldn't be read"}`);
  console.log(`\n${run.status || unread ? "FAIL" : "ok  "}  ${e.asks}`);
  for (const [what, right, of] of scores) { console.log(`      ${what.padEnd(44)} ${right}/${of}`); rows.push(`| [${e.asks}](${e.name}/README.md) | ${what} | ${of === 100 ? `${right}%` : `**${right}** of ${of}`} |`); }
}
if (process.argv.includes("--write")) {
  const wild = json("wild-repos/results.json").facts as Record<string, { asked: number; right: number; honestNo: number; missed: number; wrong: number }>, sum = (k: "asked" | "right" | "honestNo" | "wrong") => Object.values(wild).reduce((a, g) => a + g[k], 0);
  rows.unshift(`| [The basics on 35 repos nobody chose](wild-repos/README.md) \\* | Right, or an honest no | **${sum("right") + sum("honestNo")}** of ${sum("asked")} |`, `| | Wrong | ${sum("wrong")} of ${sum("asked")} |`);
  writeFileSync(resolve(import.meta.dirname, "../../eval/SCOREBOARD.md"), `# Scoreboard

Written by \`cd web && npm run evals -- --write\`. No model runs, so the same code gives the same numbers.

| What we ask | Counted as right | Score |
| --- | --- | ---: |
${rows.join("\n")}

\\* Needs 1.3 GB of checkouts, so this row is from its last committed run.

What keeps the low scores low is in [BLOCKERS.md](BLOCKERS.md).
`);
}
console.log(broke.length ? `\n${broke.length} failed:\n${broke.map((b) => `  ${b}`).join("\n")}` : "\nNothing that was right turned wrong.");
process.exitCode = broke.length ? 1 : 0;
