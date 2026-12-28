/** Bench-only cross-encoder. The product's own reranker is the calibrated mix in ranking.ts. */
import { resolve } from "node:path";
import { withRemoteModels } from "./bench-models.mjs";

export const RERANK_MODEL = process.env.RAG_RERANK_MODEL || "Xenova/ms-marco-MiniLM-L-6-v2";
const cacheDir = resolve(process.env.RAG_MODEL_CACHE || ".cache/models");

let ce: { tok: any; model: any } | null = null;
/** One relevance score per passage, higher is better. */
export async function crossScores(q: string, passages: string[]) {
  if (!ce) {
    const name = "@huggingface/transformers";
    const t: any = await import(/* @vite-ignore */ name);
    t.env.cacheDir = cacheDir;
    // The embedder has locked remote downloads by now (it verified its own
    // files first); this bench-only model may download for its own load.
    ce = await withRemoteModels(t.env, async () => ({
      tok: await t.AutoTokenizer.from_pretrained(RERANK_MODEL),
      model: await t.AutoModelForSequenceClassification.from_pretrained(RERANK_MODEL, {
        dtype: "q8",
      }),
    }));
  }
  const out: number[] = [];
  for (let i = 0; i < passages.length; i += 10) {
    const batch = passages.slice(i, i + 10);
    const inputs = ce.tok(new Array(batch.length).fill(q), {
      text_pair: batch,
      padding: true,
      truncation: true,
      max_length: 384,
    });
    const { logits } = await ce.model(inputs);
    const w = logits.dims.at(-1) ?? 1;
    for (let j = 0; j < batch.length; j += 1) out.push(Number(logits.data[j * w + w - 1]));
  }
  return out;
}
