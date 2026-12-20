/**
 * The parsed-vector cache on the dense path.
 *
 * Parsing the text embeddings cost about eighty times the cosine it feeds, so
 * the parse is cached. A cache here can silently answer from a stale vector, so
 * these tests pin the three things that make it safe: it is reused for an
 * unchanged row set, it is not reused when a single embedding changes, and the
 * top-k it produces is identical to an uncached run.
 */
import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { retrieveFromRows, retrieveDenseCacheStats, resetDenseCacheForTests, DENSE_CACHE_LIMIT, type SearchRow } from "./retrieve-core.ts";
import { parseCorpusScope } from "./corpus-scope.ts";

const durable = { backend: "pglite" as const, durable: true, denseAvailable: true, warning: null };

function vec(seed: number, dim = 8): number[] {
  return Array.from({ length: dim }, (_, d) => Math.sin((seed + 1) * (d + 1) * 0.7));
}

function row(id: string, text: string, embedding: number[] | null): SearchRow {
  return {
    title: "README.md",
    slug: "readme",
    indexedAt: null,
    corpusId: "seed-lab",
    chunk: {
      id,
      document_id: "doc-1",
      ordinal: Number(id.slice(1)),
      text,
      token_count: 2,
      heading: null,
      embedding: embedding ? JSON.stringify(embedding) : null,
      embedding_model: "gemini-embedding-2",
      content_hash: `hash-${text}`,
      created_at: "",
      filepath: null,
      language: null,
      symbol: null,
      chunk_kind: "prose",
      corpus_id: "seed-lab",
    },
  } as SearchRow;
}

const query = vec(0);
const corpus = () => [
  row("c0", "alpha bravo", vec(1)),
  row("c1", "charlie delta", vec(2)),
  row("c2", "echo foxtrot", vec(3)),
];

function retrieve(rows: SearchRow[]) {
  return retrieveFromRows({
    query: "alpha bravo",
    queryVector: query,
    mode: "dense",
    topK: 3,
    embeddingModel: "gemini-embedding-2",
    rows,
    storage: durable,
    corpusScope: parseCorpusScope("seed-lab"),
  });
}

beforeEach(() => resetDenseCacheForTests());

describe("parsed-vector cache", () => {
  it("parses an unchanged row set once and reuses it", () => {
    retrieve(corpus());
    const afterFirst = retrieveDenseCacheStats();
    assert.equal(afterFirst.parses, 3, "first pass parses every scored row");
    retrieve(corpus());
    const afterSecond = retrieveDenseCacheStats();
    assert.equal(afterSecond.parses, 3, "second query must not re-parse");
    assert.equal(afterSecond.hits, 1);
  });

  it("does not reuse a parse when one chunk is re-embedded", () => {
    const first = retrieve(corpus());
    const before = first.chunks[0]!.score;
    const changed = corpus();
    // Same id, same content hash, same model: only the embedding column moves.
    // A fingerprint that ignored the embedding text would serve the old vector
    // and this run would score exactly as the previous one did.
    changed[0]!.chunk.embedding = JSON.stringify(vec(11));
    const second = retrieve(changed);
    assert.notEqual(second.chunks[0]!.score, before, "the new embedding must be scored");
    const stats = retrieveDenseCacheStats();
    assert.equal(stats.hits, 0, "a changed row set is never served from the cache");
    assert.equal(stats.parses, 6, "it is parsed again in full");
  });

  it("produces an identical top-k with and without a warm cache", () => {
    const cold = retrieve(corpus());
    retrieve(corpus());
    const warm = retrieve(corpus());
    assert.deepEqual(
      warm.chunks.map((c) => ({ id: c.chunkId, score: c.score, rank: c.rank })),
      cold.chunks.map((c) => ({ id: c.chunkId, score: c.score, rank: c.rank })),
    );
    assert.ok(DENSE_CACHE_LIMIT > 0);
  });

  it("does not store a scope larger than the vector budget", () => {
    // One scope, more vectors than the budget: the whole-scope LRU cannot evict
    // the entry it just wrote, so storing it would leave the cache over budget
    // forever. It must be scored and dropped instead.
    const big = Array.from({ length: DENSE_CACHE_LIMIT + 1 }, (_, i) => row(`b${i}`, `text ${i}`, vec(i % 32)));
    const first = retrieve(big);
    assert.ok(first.chunks.length > 0, "the oversized scope is still scored");
    const afterFirst = retrieveDenseCacheStats();
    assert.equal(afterFirst.entries, 0, "an oversized scope is not stored");
    assert.equal(afterFirst.vectors, 0, "no vectors are retained");
    assert.equal(afterFirst.skipped, 1, "the skip is reported, not silent");
    retrieve(big);
    const afterSecond = retrieveDenseCacheStats();
    assert.equal(afterSecond.hits, 0, "nothing to hit");
    assert.equal(afterSecond.parses, afterFirst.parses * 2, "it is parsed again in full");
  });

  it("keeps one entry per scope and stays inside the vector budget", () => {
    retrieve(corpus());
    const stats = retrieveDenseCacheStats();
    assert.equal(stats.entries, 1);
    assert.ok(stats.vectors <= DENSE_CACHE_LIMIT, `vectors ${stats.vectors} exceed ${DENSE_CACHE_LIMIT}`);
  });
});
