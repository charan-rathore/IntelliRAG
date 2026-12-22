/**
 * Does the evidence gate refuse what the source doesn't cover, when the
 * question borrows the source's own words?
 *
 *   npx tsx scripts/refusal-eval.ts [--split dev|holdout] [--write] [--check]
 *
 * --check is the CI gate: no question that is right in results.json may turn wrong.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { rowsFor } from "../src/lib/landing-desk";
import { retrieveFromRows } from "../src/lib/rag/retrieve-core";

const dir = resolve(import.meta.dirname, "../../eval/refusals");
type Data = { sources: Record<string, { split: string; file: string }>; questions: [string, boolean, string][] };
const data = JSON.parse(readFileSync(resolve(dir, "dataset.json"), "utf8")) as Data;
const only = process.argv.includes("--split") ? process.argv[process.argv.indexOf("--split") + 1] : null;
const committed = process.argv.includes("--check") ? JSON.parse(readFileSync(resolve(dir, "results.json"), "utf8")) : null;
const out: Record<string, unknown> = {};
for (const [name, src] of Object.entries(data.sources)) {
  if (only && src.split !== only) continue;
  const { rows } = rowsFor(readFileSync(resolve(dir, src.file), "utf8"));
  const results = data.questions.filter(([s]) => s === name).map(([, answerable, question]) => {
    const r = retrieveFromRows({ query: question, queryVector: null, mode: "keyword", topK: 8, embeddingModel: null, rows, corpusScope: { kind: "corpus", corpusId: "desk" }, storage: { backend: "ephemeral", durable: false, denseAvailable: false, warning: null } });
    const refused = r.evidence === "insufficient" || !r.candidates.some((c) => c.usedInContext);
    return { question, answerable, refused, right: refused !== answerable, note: refused ? r.evidenceNote : undefined };
  });
  const score = (a: boolean) => { const g = results.filter((r) => r.answerable === a); return `${g.filter((r) => r.right).length}/${g.length}`; };
  console.log(`${name} (${src.split}): refused what it should ${score(false)}, kept what it should ${score(true)}`);
  for (const r of results.filter((x) => !x.right)) console.log(`  ${r.answerable ? "refused an answerable question" : "answered instead of refusing"}: ${r.question}`);
  for (const was of committed?.[name].results ?? []) {
    if (!was.right || results.find((r) => r.question === was.question)?.right) continue;
    console.error(`regressed: ${was.question}`);
    process.exitCode = 1;
  }
  out[name] = { split: src.split, unanswerableRefused: score(false), answerableKept: score(true), results };
}
if (process.argv.includes("--write")) writeFileSync(resolve(dir, "results.json"), JSON.stringify(out, null, 2) + "\n");
