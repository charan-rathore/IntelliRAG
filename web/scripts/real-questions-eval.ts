/**
 * Titles of real GitHub issues, asked as they were typed. For each: did the
 * right passage reach the answer, was the line that settles it quoted, and
 * when the README doesn't cover it, did the gate say so?
 *
 *   npx tsx scripts/real-questions-eval.ts [--split dev|holdout] [--check] [-v]
 *   npx tsx scripts/real-questions-eval.ts --write
 *
 * --check is the CI gate: nothing right in results.json may turn wrong.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { askDocument } from "../src/lib/landing-ask";
import { PINNED } from "../src/lib/landing-repo";
import { rowsFor } from "../src/lib/landing-desk";
import { extractiveAnswer, PASSAGES_DIVIDER } from "../src/lib/rag/extractive";
import { retrieveFromRows } from "../src/lib/rag/retrieve-core";

const dir = resolve(import.meta.dirname, "../../eval/real-questions");
type Q = { repo: string; question: string; answer: string[] | null; issue: string };
const data = JSON.parse(readFileSync(resolve(dir, "dataset.json"), "utf8")) as { sources: Record<string, { split: string; file: string }>; questions: Q[] };
const arg = (f: string) => (process.argv.includes(f) ? process.argv[process.argv.indexOf(f) + 1] : null);
const only = arg("--split");
if (process.argv.includes("--write") && process.argv.length !== 3) throw new Error("Use --write alone to refresh both splits");
if (process.argv.includes("--split") && !Object.values(data.sources).some((src) => src.split === only)) throw new Error("Expected --split dev or --split holdout");
const before = process.argv.includes("--check") ? JSON.parse(readFileSync(resolve(dir, "results.json"), "utf8")) : null;
/** Quotes drop links and backticks move; compare the words. */
const plain = (s: string) => s.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/[`*_]/g, "").replace(/\s+/g, " ").toLowerCase();
const out: Record<string, unknown> = {};
for (const [name, src] of Object.entries(data.sources)) {
  if (only && src.split !== only) continue;
  const source = readFileSync(resolve(dir, src.file), "utf8");
  const { rows } = rowsFor(source);
  const repo = Object.keys(PINNED).find((key) => PINNED[key] === name);
  if (!repo) throw new Error(`No pinned repository for ${name}`);
  const results = data.questions.filter((q) => q.repo === name).map((q) => {
    const r = retrieveFromRows({ query: q.question, queryVector: null, mode: "keyword", topK: 8, embeddingModel: null, rows, corpusScope: { kind: "corpus", corpusId: "desk" }, storage: { backend: "ephemeral", durable: false, denseAvailable: false, warning: null } });
    const kept = r.candidates.filter((c) => c.usedInContext);
    const refused = r.evidence === "insufficient" || !kept.length;
    const shown = refused ? "" : extractiveAnswer(q.question, kept).split(PASSAGES_DIVIDER)[0]!;
    const has = (text: string) => !!q.answer?.some((a) => plain(text).includes(plain(a)));
    // The first screen chooses one section and can show different evidence.
    const reader = askDocument(source, q.question, repo);
    const readerRight = q.answer ? has(reader.quotes.map((quote) => quote.text).join(" ")) : reader.outcome === "refused";
    return { ...q, readerRight, refused, found: !refused && kept.some((c) => has(c.text)), quoted: has(shown), ...(process.argv.includes("-v") ? { shown } : {}) };
  });
  const yes = results.filter((r) => r.answer), no = results.filter((r) => !r.answer);
  const s = { split: src.split, passageFound: [yes.filter((r) => r.found).length, yes.length], lineQuoted: [yes.filter((r) => r.quoted).length, yes.length], refusedCorrectly: [no.filter((r) => r.refused).length, no.length] };
  console.log(`${name} (${src.split}): passage found ${s.passageFound.join("/")}, line quoted ${s.lineQuoted.join("/")}, said no when it should ${s.refusedCorrectly.join("/")}`);
  console.log(`  Reader: line quoted ${yes.filter((r) => r.readerRight).length}/${yes.length}, correctly refused ${no.filter((r) => r.readerRight).length}/${no.length}`);
  if (only || process.argv.includes("-v")) for (const r of results) {
    const bad = r.answer ? (r.quoted ? null : r.refused ? "REFUSED" : r.found ? "found, not quoted" : "WRONG PASSAGE") : r.refused ? null : "SHOULD REFUSE";
    if (!r.readerRight) console.log(`  READER MISS: ${r.issue} ${r.question}`);
    if (bad) console.log(`  ${bad}: ${r.question}${"shown" in r ? `\n      want: ${r.answer?.join(" / ")}\n${String(r.shown).split("\n").slice(1, 9).map((l) => "      | " + l.slice(0, 170)).join("\n")}` : ""}`);
  }
  if (before && !before[name]?.results?.length) throw new Error(`Missing baseline for ${name}`);
  for (const was of (before?.[name]?.results ?? []) as typeof results) {
    const now = results.find((r) => r.issue === was.issue);
    if (typeof was.readerRight !== "boolean") throw new Error(`Missing reader baseline for ${was.issue}`);
    if (was.readerRight && !now?.readerRight) { console.error(`regressed (reader): ${was.issue} ${was.question}`); process.exitCode = 1; }
    for (const k of ["found", "quoted"] as const) if (was.answer && was[k] && !now?.[k]) { console.error(`regressed (${k}): ${was.question}`); process.exitCode = 1; }
    if (!was.answer && was.refused && !now?.refused) { console.error(`regressed (refused): ${was.question}`); process.exitCode = 1; }
  }
  out[name] = { ...s, results };
}
if (process.argv.includes("--write")) writeFileSync(resolve(dir, "results.json"), JSON.stringify(out, null, 1) + "\n");
