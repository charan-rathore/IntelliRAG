import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  LOCAL_EMBED_MODEL,
  LOCAL_EMBED_REVISION,
  localEmbedIntegrityPlan,
} from "./local-embed.server.ts";

const PINNED = "ea104dacec62c0de699686887e3f920caeb4f3e3";

describe("local embedding supply-chain pin", () => {
  it("pins the default model to an exact Hugging Face revision", () => {
    assert.equal(LOCAL_EMBED_MODEL, "Xenova/bge-small-en-v1.5");
    assert.match(LOCAL_EMBED_REVISION, /^[0-9a-f]{40}$/);
  });

  it("verifies all four cached files for the default q8 configuration", () => {
    const plan = localEmbedIntegrityPlan({ model: "Xenova/bge-small-en-v1.5", revision: PINNED, dtype: "q8" });
    assert.equal(plan.kind, "verify");
    if (plan.kind !== "verify") return;
    assert.deepEqual(
      plan.files.map((f) => f.path),
      ["config.json", "tokenizer.json", "tokenizer_config.json", "onnx/model_quantized.onnx"],
    );
    for (const f of plan.files) assert.match(f.sha256, /^[0-9a-f]{64}$/);
  });

  it("has recorded weight hashes for fp32 and int8 dtypes at the pin", () => {
    for (const dtype of ["fp32", "int8"]) {
      const plan = localEmbedIntegrityPlan({ model: "Xenova/bge-small-en-v1.5", revision: PINNED, dtype });
      assert.equal(plan.kind, "verify", dtype);
    }
  });

  it("skips verification for a custom model, with the reason recorded", () => {
    const plan = localEmbedIntegrityPlan({ model: "other/model", revision: PINNED, dtype: "q8" });
    assert.equal(plan.kind, "skip");
    if (plan.kind === "skip") assert.match(plan.reason, /custom model/);
  });

  it("skips verification for a custom revision, with the reason recorded", () => {
    const plan = localEmbedIntegrityPlan({ model: "Xenova/bge-small-en-v1.5", revision: "main", dtype: "q8" });
    assert.equal(plan.kind, "skip");
    if (plan.kind === "skip") assert.match(plan.reason, /custom revision/);
  });

  it("skips verification for a dtype with no recorded hash at the pin", () => {
    const plan = localEmbedIntegrityPlan({ model: "Xenova/bge-small-en-v1.5", revision: PINNED, dtype: "q4" });
    assert.equal(plan.kind, "skip");
    if (plan.kind === "skip") assert.match(plan.reason, /no recorded hash/);
  });
});
