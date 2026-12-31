import { readFileSync } from "node:fs";
const rows = JSON.parse(readFileSync(new URL("./2027-01-01.json", import.meta.url), "utf8")), sum = (f, l = rows) => l.reduce((n, r) => n + f(r), 0), pct = (a, b) => `${a} of ${b} (${Math.round((a / b) * 100)}%)`;
for (const r of rows) console.log(r.repo.padEnd(26), pct(r.taken.length, r.unassigned));
const rest = rows.filter((r) => r.repo !== "apache/airflow");
console.log(`\nAlready has an open fix: ${pct(sum((r) => r.taken.length), sum((r) => r.unassigned))}`);
console.log(`Without the largest project: ${pct(sum((r) => r.taken.length, rest), sum((r) => r.unassigned, rest))}`);
