import assert from "node:assert/strict";
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { test } from "node:test";

import type { QueryEvent } from "./query.server";

/**
 * The cache is keyed by the question that was actually searched: a follow-up
 * is searched as what it means in the conversation ("and how was it fixed?"
 * resolves to the full question), so the answer has to be stored under that
 * resolved text. Stored under the few words the user typed, an identical
 * follow-up can never find it again, and a later standalone question that
 * happens to read the same way could be served a contextual answer.
 */
test("a follow-up is cached under the question that was searched", async (t) => {
  const env = process.env;
  const globals = globalThis as typeof globalThis & {
    __intelliragMemory?: unknown;
    __intelliragGraph?: unknown;
    __intelliragSuggestions?: unknown;
  };
  const previous = {
    memory: globals.__intelliragMemory,
    graph: globals.__intelliragGraph,
    suggestions: globals.__intelliragSuggestions,
  };
  const paths = new Set([
    "/tmp/intellirag-memory.json",
    "/tmp/intellirag-graphify.json",
    "/tmp/intellirag-suggested-questions.json",
  ]);
  const sidecars = new Map<string, string>();
  const read = fs.readFileSync;
  const write = fs.writeFileSync;
  const readSpy = t.mock.method(fs, "readFileSync", ((path, ...args) => {
    if (!paths.has(String(path))) return read(path, ...args);
    const value = sidecars.get(String(path));
    if (value === undefined) throw new Error("No test sidecar");
    return value;
  }) as typeof fs.readFileSync);
  const writeSpy = t.mock.method(fs, "writeFileSync", ((path, data, ...args) => {
    if (!paths.has(String(path))) return write(path, data, ...args);
    sidecars.set(String(path), String(data));
  }) as typeof fs.writeFileSync);
  syncBuiltinESMExports();
  t.after(() => {
    process.env = env;
    globals.__intelliragMemory = previous.memory;
    globals.__intelliragGraph = previous.graph;
    globals.__intelliragSuggestions = previous.suggestions;
    readSpy.mock.restore();
    writeSpy.mock.restore();
    syncBuiltinESMExports();
  });
  process.env = { VERCEL: "1", INTELLIRAG_KEEP: "1" };
  globals.__intelliragMemory = { documents: [], chunks: [], traces: [] };
  globals.__intelliragSuggestions = { rows: [] };
  globals.__intelliragGraph = undefined;

  const { runQueryStream } = await import("./query.server");
  const history = [{ query: "What caused the Kubernetes pod scheduling failures?" }];
  const question = "what was the root cause?";

  const run = async () => {
    const events: QueryEvent[] = [];
    await runQueryStream({ question, history }, (event) => events.push(event));
    const graph = events.find((e) => e.type === "graph") as { cache?: string } | undefined;
    const done = events.find((e) => e.type === "done") as { cacheHit?: boolean } | undefined;
    return { cache: graph?.cache, cacheHit: done?.cacheHit };
  };

  const first = await run();
  assert.equal(first.cache, "miss", "the first ask is a miss");
  const second = await run();
  assert.equal(
    second.cache,
    "hit",
    "the same follow-up in the same conversation must be served from the cache",
  );
  assert.equal(second.cacheHit, true);
});
