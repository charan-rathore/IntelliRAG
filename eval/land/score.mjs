// Does "will my fix land?" hold up? The answer a visitor would have got four months ago, against what then happened.
// Run: node eval/land/score.mjs
import { readFileSync } from "node:fs";
const all = JSON.parse(readFileSync(new URL("./2026-12-29.json", import.meta.url), "utf8"));
const rows = all.filter((r) => r.now?.all >= 10 && r.past?.all >= 10), mean = (l) => l.reduce((a, b) => a + b, 0) / l.length;
// The same edges as answerOf() in web/src/lib/rag/welcome.ts
const WORDS = ["Not lately.", "Rarely.", "About one in five.", "Sometimes.", "About half the time.", "Mostly, yes."];
const level = (s) => (s > 0.56 ? 5 : s >= 0.44 ? 4 : s > 0.26 ? 3 : s >= 0.14 ? 2 : s > 0 ? 1 : 0);
const share = (w) => w.m / w.all, went = rows.map((r) => share(r.now)), usual = mean(went);
const ways = {
  "ours: counts the ones still waiting": rows.map((r) => share(r.past)),
  "how we did it before: closed ones only": rows.map((r) => (r.past.m + r.past.c ? r.past.m / (r.past.m + r.past.c) : 0)),
  "the same guess for every project": rows.map(() => usual),
};
console.log(`${rows.length} projects, ${rows.reduce((n, r) => n + r.past.all, 0)} pull requests to predict from, ${rows.reduce((n, r) => n + r.now.all, 0)} to check against\n`);
for (const [name, guess] of Object.entries(ways)) {
  const off = guess.map((g, i) => Math.abs(g - went[i])), steps = guess.map((g, i) => Math.abs(level(g) - level(went[i])));
  console.log(`${name}\n  off by ${(mean(off) * 100).toFixed(1)} points on average, ${(Math.max(...off) * 100).toFixed(0)} at worst\n  same words ${steps.filter((s) => !s).length}, one step away ${steps.filter((s) => s === 1).length}, further ${steps.filter((s) => s > 1).length}`);
}
const say = (w) => (w.m && w.w > w.all / 2 ? "Most are still waiting." : WORDS[level(share(w))]);
console.log("\nproject                         then   then happened   said then / would be right");
for (const r of [...rows].sort((a, b) => Math.abs(share(b.past) - share(b.now)) - Math.abs(share(a.past) - share(a.now))))
  console.log(`${r.repo.padEnd(30)} ${(share(r.past) * 100).toFixed(0).padStart(3)}%  ${(share(r.now) * 100).toFixed(0).padStart(3)}%   ${say(r.past)} / ${say(r.now)}`);
