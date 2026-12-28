#!/usr/bin/env node
/**
 * Does the order in integrations/prove/order.mjs put the file that turns out
 * to need a fix nearer the top than listing files by name does?
 *
 *   node measure.mjs history1.log history2.log ...
 * where each log is: git log --no-merges --first-parent --since=2021-01-01
 *   --name-status --no-renames --format='@%H%x09%ct%x09%s'
 */
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { BOT, FIX, SKIP, rank } from "../../integrations/prove/order.mjs";

const DAY = 86400, LATER = 45 * DAY, WARMUP = 120 * DAY;
function load(path) {
  const out = [];
  for (const l of readFileSync(path, "utf8").split("\n")) {
    if (l[0] === "@") { const [, t, ...s] = l.slice(1).split("\t"); out.push({ t: +t, fix: FIX.test(s.join(" ")) && !BOT.test(s.join(" ")), bot: BOT.test(s.join(" ")), files: [] }); }
    else if (l.includes("\t")) { const [how, f] = l.split("\t"); out.at(-1).files.push([how, f]); }
  }
  return out.sort((a, b) => a.t - b.t);
}
/** [is a file that later needed a fix first, how many files are read before reaching one] */
const score = (order, bad) => { const at = order.findIndex((f) => bad.has(f)); return [at === 0 ? 1 : 0, at + 1]; };
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const all = { name: [], ours: [], chance: [] };
console.log("project".padEnd(20), "changes", "  by name", "  ours", "  by chance   (a file that later needed a fix is first)");
for (const path of process.argv.slice(2)) {
  const log = load(path), fixedAt = new Map(), past = new Map(), rows = { name: [], ours: [], chance: [] };
  log.forEach((c) => { if (c.fix && c.files.length <= 30) for (const [, f] of c.files) fixedAt.set(f, [...(fixedAt.get(f) ?? []), c.t]); });
  for (const c of log) {
    const files = c.files.filter(([how, f]) => how !== "D" && !SKIP.test(f)).map(([, f]) => f);
    if (c.t > log[0].t + WARMUP && c.t < log.at(-1).t - LATER && files.length >= 3 && files.length <= 30 && !c.bot) {
      const bad = new Set(files.filter((f) => fixedAt.get(f)?.some((t) => t > c.t && t <= c.t + LATER)));
      if (bad.size && bad.size < files.length) {
        rows.name.push(score([...files].sort(), bad)); rows.ours.push(score(rank(files.map((f) => past.get(f) ?? { path: f, changes: 0, fixes: 0 })).map((f) => f.path), bad)); rows.chance.push([bad.size / files.length, 0]);
      }
    }
    if (c.files.length <= 30) for (const [, f] of c.files) { const s = past.get(f) ?? { path: f, changes: 0, fixes: 0 }; s.changes++; if (c.fix) s.fixes++; past.set(f, s); }
  }
  if (rows.name.length < 20) { console.log(basename(path).padEnd(20), rows.name.length, "too few"); continue; }
  const pct = (k) => 100 * mean(rows[k].map((r) => r[0]));
  console.log(basename(path, ".log").padEnd(26), String(rows.name.length).padStart(5), ...["name", "ours", "chance"].map((k) => pct(k).toFixed(0).padStart(8)));
  for (const k of Object.keys(all)) all[k].push([pct(k), mean(rows[k].map((r) => r[1])), rows[k].length]);
}
console.log(`\nEach project counted equally: by name ${mean(all.name.map((x) => x[0])).toFixed(0)}%, ours ${mean(all.ours.map((x) => x[0])).toFixed(0)}%, by chance ${mean(all.chance.map((x) => x[0])).toFixed(0)}%. Files read before reaching one: ${mean(all.name.map((x) => x[1])).toFixed(1)} by name, ${mean(all.ours.map((x) => x[1])).toFixed(1)} ours. ${all.name.reduce((n, x) => n + x[2], 0)} changes.`);
