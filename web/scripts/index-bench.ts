/**
 * What one question costs over a real set of docs, on the path the server
 * takes (every request loads its own rows), and what the index weighs.
 *
 *   node --expose-gc --import tsx scripts/index-bench.ts <folder of docs>...
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { rowsFor } from "../src/lib/landing-desk";
import { BM25Index } from "../src/lib/rag/bm25";
import { retrieveFromRows, type SearchRow } from "../src/lib/rag/retrieve-core";

const folders = process.argv.slice(2), QUESTIONS = ["how do I skip a test", "merge two tables", "set the context window", "proxy for the dev server", "install a python version", "bind a value", "read a csv file", "cache failed tests"];
const docsIn = (at: string): string[] => readdirSync(at, { withFileTypes: true }).flatMap((e) => e.isSymbolicLink() || e.name === ".git" || e.name === "node_modules" ? [] : e.isDirectory() ? docsIn(join(at, e.name)) : /\.(?:md|mdx|rst)$/.test(e.name) ? [join(at, e.name)] : []);
const corpus: SearchRow[] = folders.flatMap((folder) => docsIn(folder).flatMap((file) => {
  const slug = relative(folder, file);
  return rowsFor(readFileSync(file, "utf8")).rows.map((r) => ({ ...r, slug, title: slug, corpusId: "bench", chunk: { ...r.chunk, id: `${file}#${r.chunk.ordinal}`, corpus_id: "bench", content_hash: createHash("sha256").update(r.chunk.text).digest("hex") } }));
}));
if (!corpus.length) throw new Error("Give one or more folders holding .md, .mdx or .rst files.");

const ask = (query: string) => {
  const rows = corpus.map((r) => ({ ...r, chunk: { ...r.chunk } })), from = performance.now();
  retrieveFromRows({ query, queryVector: null, mode: "keyword", topK: 5, embeddingModel: null, rows, storage: { backend: "ephemeral", durable: false, denseAvailable: false, warning: null }, corpusScope: { kind: "corpus", corpusId: "bench" } });
  return performance.now() - from;
};
const first = ask(QUESTIONS[0]!), later = Array.from({ length: 5 }, () => QUESTIONS.map(ask)).flat().sort((a, b) => a - b);
console.log(`${corpus.length} passages, ${(corpus.reduce((n, r) => n + r.chunk.text.length, 0) / 1e6).toFixed(1)}M characters`);
console.log(`first question ${first.toFixed(0)} ms, then median ${later[later.length >> 1]!.toFixed(1)} ms, p95 ${later[Math.floor(later.length * 0.95)]!.toFixed(1)} ms`);

const texts = corpus.map((r) => ({ id: r.chunk.id, text: `${r.title}\n${r.chunk.text}` })), used = () => { globalThis.gc?.(); globalThis.gc?.(); const m = process.memoryUsage(); return m.heapUsed + m.external; };
for (const t of texts) t.text.charCodeAt(t.text.length - 1);
const before = used(), from = performance.now(), index = new BM25Index(texts), took = performance.now() - from;
console.log(`index built in ${took.toFixed(0)} ms${globalThis.gc ? `, holds ${((used() - before) / 1e6).toFixed(1)} MB` : ""}, ${index.size} passages`);
