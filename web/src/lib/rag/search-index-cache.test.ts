/**
 * Unit tests for the search index cache's two mechanics. The end-to-end
 * reproduction of the staleness this cache had lives in
 * `search-cache-freshness.test.ts`, which fails against the pre-fix server.
 *
 * 1. The fingerprint has to cover everything the built index reads off a row.
 *    It used to cover the corpus's shape only (row count, both edge chunk ids,
 *    total text length), which no rename or path change moves.
 * 2. The cache is bounded. Each entry holds a whole corpus index, and every URL
 *    import is its own corpus, so a long-lived server grew without limit.
 */
import "./testing/isolated-pglite-dir.mjs";
import "./testing/close-database.mjs";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { BuiltCache, indexFingerprint, SEARCH_CACHE_LIMIT } from "./search.server.ts";
import type { SearchRow } from "./retrieve-core.ts";

function row(id: string, text: string): SearchRow {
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
      token_count: text.split(" ").length,
      heading: null,
      embedding: null,
      embedding_model: null,
      content_hash: `hash-${text}`,
      created_at: "",
      filepath: "README.md",
      language: null,
      symbol: null,
      chunk_kind: "prose",
      corpus_id: "seed-lab",
    },
  } as SearchRow;
}

const corpus = [row("c0", "alpha bravo"), row("c1", "charlie delta"), row("c2", "echo foxtrot")];

describe("search index fingerprint", () => {
  it("is stable for an unchanged corpus", () => {
    assert.equal(
      indexFingerprint(corpus, undefined, 0),
      indexFingerprint(corpus.map((r) => ({ ...r })), undefined, 0),
    );
  });

  it("changes when a middle chunk is edited to the same length", () => {
    const edited = corpus.map((r) => (r.chunk.id === "c1" ? row("c1", "charlie zulu!") : r));
    assert.equal(edited[1]!.chunk.text.length, corpus[1]!.chunk.text.length);
    assert.equal(edited[0]!.chunk.id, corpus[0]!.chunk.id);
    assert.equal(edited.at(-1)!.chunk.id, corpus.at(-1)!.chunk.id);
    assert.notEqual(indexFingerprint(edited, undefined, 0), indexFingerprint(corpus, undefined, 0));
  });

  it("changes when a document is renamed or moved without changing its text", () => {
    const renamed = corpus.map((r) => ({ ...r, title: "README (revised)" }));
    assert.notEqual(indexFingerprint(renamed, undefined, 0), indexFingerprint(corpus, undefined, 0));
    const moved = corpus.map((r) => ({ ...r, chunk: { ...r.chunk, filepath: "docs/README.md" } }));
    assert.notEqual(indexFingerprint(moved, undefined, 0), indexFingerprint(corpus, undefined, 0));
  });

  it("changes when case memory or learned pairs change", () => {
    const cases = { cases: [], weights: { similar: 0.5, prior: 0.5 } };
    assert.notEqual(
      indexFingerprint(corpus, cases as never, 0),
      indexFingerprint(corpus, undefined, 0),
    );
    assert.notEqual(
      indexFingerprint(corpus, undefined, 1),
      indexFingerprint(corpus, undefined, 0),
    );
  });
});

describe("built index cache", () => {
  const built = (key: string) => ({ key }) as never;

  it("misses on a stale fingerprint instead of serving the old index", () => {
    const cache = new BuiltCache();
    cache.set("seed-lab", built("v1"));
    assert.equal(cache.get("seed-lab", "v1"), cache.get("seed-lab", "v1"));
    assert.equal(cache.get("seed-lab", "v2"), undefined);
  });

  it("keeps the newest entries and evicts the oldest", () => {
    const cache = new BuiltCache(2);
    cache.set("a", built("1"));
    cache.set("b", built("2"));
    cache.set("c", built("3"));
    assert.equal(cache.size, 2);
    assert.equal(cache.get("a", "1"), undefined);
    assert.ok(cache.get("b", "2"));
    assert.ok(cache.get("c", "3"));
  });

  it("re-setting a corpus makes it the newest rather than a second entry", () => {
    const cache = new BuiltCache(2);
    cache.set("a", built("1"));
    cache.set("b", built("2"));
    cache.set("a", built("1b"));
    cache.set("c", built("3"));
    assert.equal(cache.size, 2);
    assert.ok(cache.get("a", "1b"));
    assert.equal(cache.get("b", "2"), undefined);
  });

  it("defaults to a bounded number of corpora", () => {
    const cache = new BuiltCache();
    for (let i = 0; i < SEARCH_CACHE_LIMIT + 4; i += 1) cache.set(`corpus-${i}`, built(String(i)));
    assert.equal(cache.size, SEARCH_CACHE_LIMIT);
  });
});
