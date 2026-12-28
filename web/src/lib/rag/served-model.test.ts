import assert from "node:assert/strict";
import test from "node:test";
import { decodeCompletion, readGenerationStream, recordedModel, sameModel } from "./generation-result";

const stream = (...events: unknown[]) => new Blob(events.map((e) => `data: ${JSON.stringify(e)}\n\n`)).stream() as ReadableStream<Uint8Array>;

test("a reply says which model answered", () => {
  assert.equal(decodeCompletion({ model: "x-lite", choices: [{ message: { content: "hi" }, finish_reason: "stop" }] }, "openai").served, "x-lite");
  assert.equal(decodeCompletion({ modelVersion: "gemini-9-pro-002", candidates: [] }, "google").served, "gemini-9-pro-002");
  assert.equal(decodeCompletion({ model: 7, choices: [] }, "openai").served, undefined);
});
test("a stream reports the name once, and again if it changes midway", async () => {
  const seen: string[] = [];
  const text = await readGenerationStream(stream(
    { model: "x-pro", choices: [{ delta: { content: "a" } }] },
    { model: "x-pro", choices: [{ delta: { content: "b" } }] },
    { model: "x-lite", choices: [{ delta: { content: "c" }, finish_reason: "stop" }] },
  ), "openai", () => {}, (m) => seen.push(m));
  assert.equal(text, "abc");
  assert.deepEqual(seen, ["x-pro", "x-lite"]);
});
test("a dated release is the same model; a smaller one is not", () => {
  for (const served of ["google/x-pro", "models/x-pro", "x-pro-002", "x-pro-2026-11-10", "x-pro-20261110", "x-pro-latest", "x-pro-preview-09-2026"]) assert.ok(sameModel("x-pro", served), served);
  for (const served of ["x-pro-lite", "x-pro-3-mini", "x", "y-pro"]) assert.ok(!sameModel("x-pro", served), served);
});
test("the record keeps the name asked for and adds the one that came back", () => {
  assert.equal(recordedModel("x-pro", []), "x-pro");
  assert.equal(recordedModel("google/x-pro", ["x-pro"]), "google/x-pro");
  assert.equal(recordedModel("x-pro", ["x-pro-002"]), "x-pro (served as x-pro-002)");
  assert.equal(recordedModel("x-pro", ["x-lite"]), "x-pro (answered by x-lite)");
});
