import assert from "node:assert/strict";
import { test } from "node:test";
import { reportBenchFailure, withRemoteModels } from "./bench-models.mjs";

// The product's embedder verifies its model files and then sets
// env.allowRemoteModels = false on the shared transformers env (#168). The
// semantic bench loaded its cross-encoder afterwards through the same env, so
// the first download was refused and every bench run since crashed.

test("a bench-only model may download while it loads, then the lock is back", async () => {
  const env = { allowRemoteModels: false };
  const seen = await withRemoteModels(env, async () => env.allowRemoteModels);
  assert.equal(seen, true);
  assert.equal(env.allowRemoteModels, false);
});

test("the lock comes back even when the load fails", async () => {
  const env = { allowRemoteModels: false };
  await assert.rejects(withRemoteModels(env, async () => { throw new Error("404"); }), /404/);
  assert.equal(env.allowRemoteModels, false);
});

test("a failed bench says so in its own output, not only in its exit code", () => {
  const lines = [];
  const code = reportBenchFailure(new Error("tokenizer.json not found"), (l) => lines.push(l));
  assert.equal(code, 1);
  assert.match(lines.join("\n"), /Semantic bench failed.*tokenizer\.json not found/s);
});
