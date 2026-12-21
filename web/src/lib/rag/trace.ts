import { tokenize } from "./text";
import type { CoverageKind, LayerLatencies } from "./types";

const STOP = new Set([
  "the",
  "and",
  "for",
  "you",
  "with",
  "from",
  "that",
  "this",
  "what",
  "how",
  "why",
  "are",
  "was",
  "were",
  "into",
  "your",
  "a",
  "an",
  "of",
  "to",
  "in",
  "on",
  "or",
  "do",
  "does",
  "is",
  "it",
  "as",
]);

export function overlapTerms(query: string, text: string, limit = 5): string[] {
  const q = tokenize(query).filter((t) => t.length > 2 && !STOP.has(t));
  const doc = new Set(tokenize(text));
  const hits: string[] = [];
  for (const t of q) {
    if (doc.has(t) && !hits.includes(t)) hits.push(t);
    if (hits.length >= limit) break;
  }
  return hits;
}

export function dropReason(opts: {
  usedInContext: boolean;
  afterCliff: boolean;
  afterMmr: boolean;
}): string | undefined {
  if (opts.usedInContext) return undefined;
  if (!opts.afterCliff) return "Below the rank-1 score cliff. kept for inspection, not sent to Flash";
  if (!opts.afterMmr) return "Outside the top context window (retrieve many, generate from few)";
  return "Outside the context token budget";
}

export function coverageOf(opts: {
  refused: boolean;
  grounded: boolean;
  answer: string;
}): CoverageKind {
  if (opts.refused) return "refused";
  if (/^not in the indexed corpus/i.test(opts.answer.trim())) return "refused";
  if (opts.grounded) return "grounded";
  return "refused";
}

export function bottleneckOf(latencies: LayerLatencies): keyof LayerLatencies | null {
  let best: keyof LayerLatencies | null = null;
  let max = -1;
  for (const [k, v] of Object.entries(latencies)) {
    if (typeof v === "number" && v > max) {
      max = v;
      best = k;
    }
  }
  return best;
}
