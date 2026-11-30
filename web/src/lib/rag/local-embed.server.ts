/**
 * Local sentence embeddings: no API key, no network after the first model
 * download, no per-query cost.
 *
 * Default model: BAAI bge-small-en-v1.5 (33M parameters, 384 dimensions) as
 * int8 ONNX through @huggingface/transformers. CLS pooling and the query
 * instruction follow the model card. The package is loaded lazily and is
 * optional: when it is not installed, `localEmbeddingsAvailable()` resolves
 * false and callers keep BM25.
 *
 * Supply chain: the default model is pinned to an exact Hugging Face
 * revision. Before the runtime parses anything, the config, tokenizer and
 * active-dtype weight are fetched/verified against sha256 values recorded in
 * this file (HF LFS oids and raw-file hashes at that revision); remote fetch
 * is then disabled for the pipeline. A mismatch or fetch failure fails the load and
 * callers keep BM25 - a poisoned or corrupted model artifact never answers a
 * query. Overriding the model or revision via env skips verification (an
 * operator choice, surfaced in `localEmbedStatus().integrity`).
 */
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { isServerlessRuntime } from "./storage";
import { EMBEDDING_MODEL } from "./types";

const DEFAULT_LOCAL_EMBED_MODEL = "Xenova/bge-small-en-v1.5";
export const LOCAL_EMBED_MODEL = process.env.RAG_LOCAL_EMBED_MODEL || DEFAULT_LOCAL_EMBED_MODEL;
export const LOCAL_EMBED_QUERY_PREFIX =
  process.env.RAG_LOCAL_EMBED_QUERY_PREFIX ??
  "Represent this sentence for searching relevant passages: ";
const POOLING = (process.env.RAG_LOCAL_EMBED_POOLING || "cls") as "cls" | "mean";
const DTYPE = process.env.RAG_LOCAL_EMBED_DTYPE || "q8";

/** Exact upstream revision the default model is pinned to (HF commit sha). */
const DEFAULT_LOCAL_EMBED_REVISION = "ea104dacec62c0de699686887e3f920caeb4f3e3";
export const LOCAL_EMBED_REVISION =
  process.env.RAG_LOCAL_EMBED_REVISION || DEFAULT_LOCAL_EMBED_REVISION;

/** transformers.js v3 dtype option -> ONNX weight file inside the model repo. */
const DTYPE_FILE: Record<string, string> = {
  fp32: "onnx/model.onnx",
  fp16: "onnx/model_fp16.onnx",
  int8: "onnx/model_int8.onnx",
  q8: "onnx/model_quantized.onnx",
  q4: "onnx/model_q4.onnx",
  q4f16: "onnx/model_q4f16.onnx",
  bnb4: "onnx/model_bnb4.onnx",
};

/**
 * Recorded sha256 of each default-model file at the pinned revision: LFS
 * oids from the HF API for the weights, raw-content hashes for the rest.
 * Re-record deliberately when the pin moves; never copy from a live cache.
 */
const PINNED_FILE_SHA256: Record<string, string> = {
  "config.json": "fa73f90bf92c8cace1fbcb709626306f2bdbc9ea3e5b5f94b440df9b6aa56350",
  "tokenizer.json": "d241a60d5e8f04cc1b2b3e9ef7a4921b27bf526d9f6050ab90f9267a1f9e5c66",
  "tokenizer_config.json": "9261e7d79b44c8195c1cada2b453e55b00aeb81e907a6664974b4d7776172ab3",
  "onnx/model_quantized.onnx": "6c9c6101a956d62dfb5e7190c538226c0c5bb9cb27b651234b6df063ee7dbfe4",
  "onnx/model_int8.onnx": "bf64d05457cb391fa88d045faf5927a15ea36d96228ddf23ea970087afdc1197",
  "onnx/model.onnx": "828e1496d7fabb79cfa4dcd84fa38625c0d3d21da474a00f08db0f559940cf35",
};

export type LocalEmbedIntegrityPlan =
  | { kind: "verify"; files: { path: string; sha256: string }[] }
  | { kind: "skip"; reason: string };

/** Pure: which cached files must hash to recorded values, or why we skip. */
export function localEmbedIntegrityPlan(env: {
  model: string;
  revision: string;
  dtype: string;
}): LocalEmbedIntegrityPlan {
  if (env.model !== DEFAULT_LOCAL_EMBED_MODEL) {
    return { kind: "skip", reason: `custom model ${env.model} has no recorded hashes` };
  }
  if (env.revision !== DEFAULT_LOCAL_EMBED_REVISION) {
    return { kind: "skip", reason: `custom revision ${env.revision} has no recorded hashes` };
  }
  const weight = DTYPE_FILE[env.dtype];
  if (!weight || !PINNED_FILE_SHA256[weight]) {
    return { kind: "skip", reason: `dtype ${env.dtype} has no recorded hash at the pinned revision` };
  }
  return {
    kind: "verify",
    files: ["config.json", "tokenizer.json", "tokenizer_config.json", weight].map((path) => ({
      path,
      sha256: PINNED_FILE_SHA256[path]!,
    })),
  };
}

export type FetchBytes = (url: string) => Promise<Uint8Array>;

const defaultFetchBytes: FetchBytes = async (url) => {
  const res = await fetch(url, { redirect: "follow" });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return new Uint8Array(await res.arrayBuffer());
};

const sha256Hex = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

/**
 * Make the cache hold exactly the recorded bytes BEFORE the ONNX runtime or
 * tokenizer parser sees any of them. A cached file that matches is kept; one
 * that does not is deleted and re-fetched; a missing one is fetched. Every
 * fetched body is hashed in memory and written (temp file + rename) only if it
 * matches, so an unverified byte never reaches the cache path. Throws on any
 * mismatch or fetch failure; the caller then never constructs the pipeline.
 */
export async function ensureVerifiedModelFiles(
  cacheDir: string,
  plan: Extract<LocalEmbedIntegrityPlan, { kind: "verify" }>,
  model: string,
  revision: string,
  fetchBytes: FetchBytes = defaultFetchBytes,
): Promise<void> {
  for (const file of plan.files) {
    const full = join(cacheDir, model, revision, file.path);
    try {
      if (sha256Hex(await readFile(full)) === file.sha256) continue;
      await rm(full, { force: true });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    const url = `https://huggingface.co/${model}/resolve/${revision}/${file.path}`;
    const bytes = await fetchBytes(url);
    const actual = sha256Hex(bytes);
    if (actual !== file.sha256) {
      throw new Error(
        `Local embedding model failed its integrity check: ${file.path} sha256 ${actual} != recorded ${file.sha256} ` +
          `(${model}@${revision}). Refusing to load the artifact.`,
      );
    }
    await mkdir(dirname(full), { recursive: true });
    const tmp = `${full}.${process.pid}.tmp`;
    await writeFile(tmp, bytes);
    await rename(tmp, full);
  }
}

type Extractor = (
  texts: string[],
  opts: { pooling: "cls" | "mean"; normalize: boolean },
) => Promise<{ data: Float32Array; dims: number[] }>;

const state: {
  pipe: Extractor | null;
  loading: Promise<Extractor | null> | null;
  failed: string | null;
  integrity: string | null;
} = {
  pipe: null,
  loading: null,
  failed: null,
  integrity: null,
};

/**
 * Whether the local pipeline may load at all. The model downloads tens of MB
 * on first use and loads a native ONNX runtime, so on a serverless function
 * (ephemeral disk, cold starts) the default is OFF: an operator opts in with
 * RAG_LOCAL_EMBED=on after checking the runtime fits. On a persistent node
 * process the default is ON, which is the deployment this fallback is for.
 * RAG_LOCAL_EMBED=off disables it anywhere. A failed load is cached for the
 * process, so a missing package or unreachable hub does not retry per query.
 */
export type LocalEmbedSetting = "on" | "off" | "auto";

export function resolveLocalEmbedEnabled(env: {
  RAG_LOCAL_EMBED?: string;
  serverless: boolean;
}): boolean {
  const setting = (env.RAG_LOCAL_EMBED || "auto").toLowerCase();
  if (setting === "on") return true;
  if (setting === "off") return false;
  return !env.serverless;
}

function configured(): boolean {
  return resolveLocalEmbedEnabled({
    RAG_LOCAL_EMBED: process.env.RAG_LOCAL_EMBED,
    serverless: isServerlessRuntime(),
  });
}

function load(): Promise<Extractor | null> {
  if (!configured()) {
    state.failed ??= "Local embeddings disabled (RAG_LOCAL_EMBED=off, or auto on a serverless runtime)";
    return Promise.resolve(null);
  }
  state.loading ??= (async () => {
    try {
      // A variable specifier keeps bundlers and the type checker from
      // requiring the optional package.
      const name = "@huggingface/transformers";
      const mod = (await import(/* @vite-ignore */ name)) as {
        pipeline: (
          task: string,
          model: string,
          opts: Record<string, unknown>,
        ) => Promise<Extractor>;
        env: { cacheDir: string; allowRemoteModels: boolean };
      };
      if (process.env.RAG_MODEL_CACHE) mod.env.cacheDir = process.env.RAG_MODEL_CACHE;
      const plan = localEmbedIntegrityPlan({ model: LOCAL_EMBED_MODEL, revision: LOCAL_EMBED_REVISION, dtype: DTYPE });
      if (plan.kind === "verify") {
        // Verify (and if needed fetch) first, then forbid any further remote
        // fetch so the pipeline can only read the files that were just hashed.
        await ensureVerifiedModelFiles(mod.env.cacheDir, plan, LOCAL_EMBED_MODEL, LOCAL_EMBED_REVISION);
        mod.env.allowRemoteModels = false;
        state.integrity = "verified";
      } else {
        state.integrity = `skipped: ${plan.reason}`;
      }
      const pipe = await mod.pipeline("feature-extraction", LOCAL_EMBED_MODEL, {
        dtype: DTYPE,
        revision: LOCAL_EMBED_REVISION,
      });
      state.pipe = pipe;
      return pipe;
    } catch (error) {
      state.pipe = null;
      state.integrity = null;
      state.failed = error instanceof Error ? error.message : String(error);
      return null;
    }
  })();
  return state.loading;
}

export async function localEmbeddingsAvailable(): Promise<boolean> {
  return Boolean(await load());
}

export function localEmbedStatus() {
  return {
    model: LOCAL_EMBED_MODEL,
    revision: LOCAL_EMBED_REVISION,
    pooling: POOLING,
    dtype: DTYPE,
    resident: Boolean(state.pipe),
    failed: state.failed,
    integrity: state.integrity,
  };
}

/** L2-normalised embeddings, one per text, in input order. */
export async function localEmbed(
  texts: string[],
  task: "query" | "document",
  batchSize = 32,
): Promise<Float32Array[]> {
  const pipe = await load();
  if (!pipe) throw new Error(`Local embeddings unavailable: ${state.failed ?? "not loaded"}`);
  // Batch texts of similar length together: every text in a batch is padded
  // to the longest one, so mixed lengths waste most of the compute.
  const order = texts.map((_, i) => i).sort((a, b) => texts[a]!.length - texts[b]!.length);
  const out: Float32Array[] = new Array(texts.length);
  for (let i = 0; i < order.length; i += batchSize) {
    const idx = order.slice(i, i + batchSize);
    const batch = idx.map((k) => (task === "query" ? LOCAL_EMBED_QUERY_PREFIX : "") + texts[k]!);
    const t = await pipe(batch, { pooling: POOLING, normalize: true });
    const dim = t.dims.at(-1)!;
    idx.forEach((k, j) => (out[k] = t.data.slice(j * dim, (j + 1) * dim)));
  }
  return out;
}

/**
 * Which model's backlog a pending-embedding count should report: the model
 * that would actually embed next. Pure and non-loading — it reads config
 * only, so a status check never downloads a model.
 */
export function selectedEmbedModel(
  hostedAvailable: boolean,
  env: { RAG_LOCAL_EMBED?: string; serverless: boolean } = {
    RAG_LOCAL_EMBED: process.env.RAG_LOCAL_EMBED,
    serverless: isServerlessRuntime(),
  },
): string {
  if (!hostedAvailable && resolveLocalEmbedEnabled(env)) return LOCAL_EMBED_MODEL;
  return EMBEDDING_MODEL;
}
