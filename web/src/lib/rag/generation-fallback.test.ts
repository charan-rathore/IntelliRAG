import { it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { QueryEvent } from "./query.server";

// The evidence is found and gated before any model runs. Losing the model
// must cost the written prose, never the cited lines.
it("a failed generation falls back to the source's own cited lines", async (t) => {
  const env = process.env;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "intellirag-fallback-"));
  const g = globalThis as typeof globalThis & { __intelliragMemory?: unknown; __intelliragSuggestions?: unknown; __intelliragGraph?: unknown };
  const previous = { memory: g.__intelliragMemory, suggestions: g.__intelliragSuggestions, graph: g.__intelliragGraph };
  t.after(() => {
    process.env = env;
    g.__intelliragMemory = previous.memory;
    g.__intelliragSuggestions = previous.suggestions;
    g.__intelliragGraph = previous.graph;
    fs.rmSync(dir, { recursive: true, force: true });
  });
  process.env = { PATH: env.PATH, HOME: env.HOME, VERCEL: "1", INTELLIRAG_KEEP: "1", OPENROUTER_API_KEY: "test-key", INTELLIRAG_GRAPH_PATH: path.join(dir, "graph.json") };
  g.__intelliragMemory = { documents: [], chunks: [], traces: [] };
  g.__intelliragSuggestions = { rows: [] };
  delete g.__intelliragGraph;

  const sse = (...frames: object[]) =>
    new Response(frames.map((f) => `data: ${JSON.stringify(f)}\n\n`).join(""), { status: 200, headers: { "content-type": "text/event-stream" } });
  let respond: () => Response = () => new Response(null, { status: 500 });
  t.mock.method(globalThis, "fetch", async () => respond());
  t.mock.method(console, "info", () => {});
  const { runQueryStream } = await import("./query.server");
  const { ensureGraph } = await import("./graphify/persist.server");
  const question = "What caused the Kubernetes pod scheduling failures?";
  const ask = async (q = question, skipCache = false) => {
    const events: QueryEvent[] = [];
    await runQueryStream({ question: q, skipCache }, (e) => events.push(e));
    const done = events.find((e) => e.type === "done");
    return { events, done: done?.type === "done" ? done : null, error: events.find((e) => e.type === "error") };
  };

  const outages: Array<[string, () => Response]> = [
    ["provider 503", () => Response.json({ error: { message: "Overloaded" } }, { status: 503 })],
    ["rate limit", () => Response.json({ error: { message: "Rate limited" } }, { status: 429 })],
    ["stream cut mid-answer", () => sse({ choices: [{ delta: { content: "Pods stayed Pen" }, finish_reason: null }] })],
  ];
  for (const [name, response] of outages) {
    respond = response;
    const { done, error } = await ask();
    assert.equal(error, undefined, name);
    assert.ok(done, name);
    assert.equal(done.model, "extractive", name);
    assert.equal(done.answerKind, "source_excerpts", name);
    assert.equal(done.degraded?.stage, "generation", name);
    assert.ok(done.citations.length > 0, name);
    assert.match(done.answer, /\[Source 1\]/, name);
    assert.doesNotMatch(done.answer, /Pods stayed Pen\b/, `${name}: the half answer is replaced`);
  }
  assert.equal((await ensureGraph()).cache.length, 0, "a fallback is never cached");

  respond = () => sse({ choices: [{ delta: { content: "One node lacked CPU [Source 1]." }, finish_reason: "stop" }] });
  const recovered = await ask();
  assert.equal(recovered.done?.cacheHit, false, "the next ask reaches the model again");
  assert.equal(recovered.done?.degraded, undefined);
  assert.equal(recovered.done?.coverage, "grounded");

  respond = () => sse({ choices: [{ delta: { content: "" }, finish_reason: "content_filter" }] });
  const blocked = await ask(question, true);
  assert.equal(blocked.done, null, "a content block is respected, not worked around");
  assert.ok(blocked.error);

  respond = () => { throw new Error("The model must not run without evidence"); };
  const refused = await ask("How does a volcano produce lava?", true);
  assert.equal(refused.done?.refused, true, "an outage never loosens the gate");
});

it("a cache write outage does not cost the visitor a finished answer", async (t) => {
  const env = process.env;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "intellirag-cache-outage-"));
  const g = globalThis as typeof globalThis & { __intelliragMemory?: unknown; __intelliragSuggestions?: unknown; __intelliragGraph?: unknown };
  const previous = { memory: g.__intelliragMemory, suggestions: g.__intelliragSuggestions, graph: g.__intelliragGraph };
  t.after(() => {
    process.env = env;
    g.__intelliragMemory = previous.memory;
    g.__intelliragSuggestions = previous.suggestions;
    g.__intelliragGraph = previous.graph;
    fs.rmSync(dir, { recursive: true, force: true });
  });
  process.env = { PATH: env.PATH, HOME: env.HOME, VERCEL: "1", INTELLIRAG_KEEP: "1", INTELLIRAG_GRAPH_PATH: path.join(dir, "graph.json") };
  g.__intelliragMemory = { documents: [], chunks: [], traces: [] };
  g.__intelliragSuggestions = { rows: [] };
  delete g.__intelliragGraph;
  const { runQueryStream } = await import("./query.server");
  const { ensureGraph } = await import("./graphify/persist.server");
  const { ensureSeedDocuments } = await import("./store.server");
  await ensureSeedDocuments();
  const state = await ensureGraph();
  // Reads keep working; adding an entry fails, the way a full or read-only store does.
  const cache = Object.assign([] as typeof state.cache, { push() { throw new Error("disk full: secret source text"); }, unshift() { throw new Error("disk full: secret source text"); } });
  Object.defineProperty(state, "cache", { configurable: true, get: () => cache, set() { throw new Error("disk full: secret source text"); } });
  const warnings: string[] = [];
  t.mock.method(console, "warn", (m: unknown) => { warnings.push(String(m)); });
  const events: QueryEvent[] = [];
  await runQueryStream({ question: "What caused the Kubernetes pod scheduling failures?", retrievalMode: "keyword" }, (e) => events.push(e));
  const done = events.find((e) => e.type === "done");
  assert.ok(done?.type === "done" && done.citations.length > 0);
  assert.ok(warnings.some((w) => w.includes("cache an answer")), warnings.join("|"));
  assert.ok(warnings.every((w) => !w.includes("secret")), "source text is never logged");
});
