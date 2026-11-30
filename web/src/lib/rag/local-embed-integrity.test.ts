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

import { mkdtemp, readFile, writeFile, mkdir, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { ensureVerifiedModelFiles } from "./local-embed.server.ts";

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const planFor = (content: Record<string, string>) => ({
  kind: "verify" as const,
  files: Object.entries(content).map(([path, c]) => ({ path, sha256: sha(c) })),
});

describe("verify-before-load cache (no runtime parse of unverified bytes)", () => {
  it("fetches a missing file, hashes it, and writes it only on a match", async () => {
    const dir = await mkdtemp(join(tmpdir(), "emb-"));
    const calls: string[] = [];
    await ensureVerifiedModelFiles(dir, planFor({ "a.json": "good" }), "m/x", "rev1", async (u) => {
      calls.push(u);
      return new TextEncoder().encode("good");
    });
    assert.deepEqual(calls, ["https://huggingface.co/m/x/resolve/rev1/a.json"]);
    assert.equal(await readFile(join(dir, "m/x/rev1/a.json"), "utf8"), "good");
  });

  it("rejects a mismatching download and leaves nothing at the cache path", async () => {
    const dir = await mkdtemp(join(tmpdir(), "emb-"));
    await assert.rejects(
      ensureVerifiedModelFiles(dir, planFor({ "w.onnx": "good" }), "m/x", "rev1", async () =>
        new TextEncoder().encode("evil"),
      ),
      /integrity check/,
    );
    await assert.rejects(readFile(join(dir, "m/x/rev1/w.onnx")), /ENOENT/);
    const left = await readdir(join(dir)).catch(() => []);
    assert.ok(!left.some((n) => n.endsWith(".tmp")));
  });

  it("replaces a tampered cached file by re-fetching verified bytes", async () => {
    const dir = await mkdtemp(join(tmpdir(), "emb-"));
    await mkdir(join(dir, "m/x/rev1"), { recursive: true });
    await writeFile(join(dir, "m/x/rev1/c.json"), "tampered");
    await ensureVerifiedModelFiles(dir, planFor({ "c.json": "good" }), "m/x", "rev1", async () =>
      new TextEncoder().encode("good"),
    );
    assert.equal(await readFile(join(dir, "m/x/rev1/c.json"), "utf8"), "good");
  });

  it("deletes a tampered cached file even when the re-fetch fails or mismatches", async () => {
    const dir = await mkdtemp(join(tmpdir(), "emb-"));
    await mkdir(join(dir, "m/x/rev1"), { recursive: true });
    await writeFile(join(dir, "m/x/rev1/c.json"), "tampered");
    await assert.rejects(
      ensureVerifiedModelFiles(dir, planFor({ "c.json": "good" }), "m/x", "rev1", async () => {
        throw new Error("offline");
      }),
      /offline/,
    );
    await assert.rejects(readFile(join(dir, "m/x/rev1/c.json")), /ENOENT/);
  });

  it("makes no network call when every cached file already matches", async () => {
    const dir = await mkdtemp(join(tmpdir(), "emb-"));
    await mkdir(join(dir, "m/x/rev1"), { recursive: true });
    await writeFile(join(dir, "m/x/rev1/c.json"), "good");
    await ensureVerifiedModelFiles(dir, planFor({ "c.json": "good" }), "m/x", "rev1", async () => {
      throw new Error("must not fetch");
    });
  });
});
