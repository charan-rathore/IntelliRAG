/**
 * IntelliRAG against plain full-text search (SQLite FTS5, BM25 with stemming),
 * on real issue titles from libraries nobody tuned for. Both search the same
 * passages. Plain search shows its top 3; it has no way to say no.
 *
 *   npx tsx scripts/plain-search-eval.ts [-v] [--write]     (Node 22 or newer)
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { rowsFor } from "../src/lib/landing-desk";
import { retrieveFromRows } from "../src/lib/rag/retrieve-core";

const dir = resolve(import.meta.dirname, "../../eval/plain-search");
type Q = { repo: string; question: string; answer: string[] | null };
type Tally = { foundRightPassage: number; saidNoRightly: number; stayedSilentWrongly: number; showedSomethingWrong: number };
const data = JSON.parse(readFileSync(resolve(dir, "dataset.json"), "utf8")) as { sources: Record<string, { file: string }>; questions: Q[] };
const verbose = process.argv.includes("-v");
/** Compare words, not markdown. */
const plain = (s: string) => s.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/[`*_]/g, "").replace(/\s+/g, " ").toLowerCase();
const empty = (): Tally => ({ foundRightPassage: 0, saidNoRightly: 0, stayedSilentWrongly: 0, showedSomethingWrong: 0 });

const out: Record<string, unknown> = {};
for (const [repo, src] of Object.entries(data.sources)) {
  const { rows } = rowsFor(readFileSync(resolve(dir, src.file), "utf8"));
  const texts = rows.map((r) => r.chunk.text);
  const db = new DatabaseSync(":memory:");
  db.exec("create virtual table passages using fts5(body, tokenize='porter unicode61')");
  const insert = db.prepare("insert into passages(rowid, body) values (?, ?)");
  texts.forEach((t, i) => insert.run(i + 1, t));
  const search = db.prepare("select rowid from passages where passages match ? order by bm25(passages) limit 3");

  const questions = data.questions.filter((q) => q.repo === repo);
  const ours = empty(), fts = empty();
  for (const q of questions) {
    const right = (shown: string[]) => shown.some((t) => q.answer?.some((a) => plain(t).includes(plain(a))));
    const r = retrieveFromRows({ query: q.question, queryVector: null, mode: "keyword", topK: 8, embeddingModel: null, rows, corpusScope: { kind: "corpus", corpusId: "desk" }, storage: { backend: "ephemeral", durable: false, denseAvailable: false, warning: null } });
    const kept = r.evidence === "insufficient" ? [] : r.candidates.filter((c) => c.usedInContext).map((c) => c.text);
    const words = q.question.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
    const hits = words.length ? search.all(words.map((w) => `"${w}"`).join(" OR ")).map((h) => texts[Number(h.rowid) - 1]!) : [];
    for (const [tally, shown] of [[ours, kept], [fts, hits]] as const) {
      if (!shown.length) tally[q.answer ? "stayedSilentWrongly" : "saidNoRightly"]++;
      else if (right(shown)) tally.foundRightPassage++;
      else tally.showedSomethingWrong++;
    }
    if (verbose) console.log(`${q.answer ? "covered    " : "not covered"} ours: ${!kept.length ? "said no" : right(kept) ? "right" : "wrong"} | plain: ${!hits.length ? "said no" : right(hits) ? "right" : "wrong"} | ${q.question}`);
  }
  const covered = questions.filter((q) => q.answer).length;
  out[repo] = { questions: questions.length, covered, intellirag: ours, plainSearch: fts };
  console.log(repo, JSON.stringify(out[repo], null, 1));
}
if (process.argv.includes("--write")) writeFileSync(resolve(dir, "results.json"), JSON.stringify(out, null, 1) + "\n");
