import { tokenize } from "./text";
import type {
  CoverageKind,
  LayerLatencies,
  RetrievalCandidate,
  RetrievalMode,
  RetrievalStageScores,
  RetrievalTrace,
} from "./types";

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

export function normalizeMap(values: Map<string, number>, id: string): number | null {
  const raw = values.get(id);
  if (raw == null) return null;
  let max = 0;
  for (const v of values.values()) if (v > max) max = v;
  if (max <= 0) return 0;
  return raw / max;
}

export function scoresFor(
  id: string,
  dense: Map<string, number>,
  keyword: Map<string, number>,
  hybrid: Map<string, number>,
  rerank: Map<string, number>,
): RetrievalStageScores {
  return {
    dense: dense.has(id) ? dense.get(id)! : null,
    keyword: keyword.has(id) ? keyword.get(id)! : null,
    hybrid: hybrid.has(id) ? hybrid.get(id)! : null,
    rerank: rerank.has(id) ? rerank.get(id)! : null,
  };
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

/**
 * The source numbers a generated answer cites, split into numbers that name a
 * passage it was given and numbers that do not. "[Source 1, 2]" and
 * "[Sources 1 and 3]" cite each number; a number past the passages handed to
 * the model cites nothing and is reported, never silently dropped.
 */
export function readCitationMarkers(answer: string, passageCount: number): { valid: number[]; invalid: number[] } {
  const valid = new Set<number>();
  const invalid = new Set<number>();
  for (const marker of answer.matchAll(/\[Sources?\s+(\d+(?:\s*(?:,|and|&)\s*\d+)*)\s*\]/gi)) {
    for (const n of marker[1]!.match(/\d+/g) ?? []) {
      const index = Number(n);
      if (index >= 1 && index <= passageCount) valid.add(index);
      else invalid.add(index);
    }
  }
  const sorted = (s: Set<number>) => [...s].sort((a, b) => a - b);
  return { valid: sorted(valid), invalid: sorted(invalid) };
}

/**
 * The grounded prompt's refusal sentence, wherever the model put it and however
 * it was emphasised ("**Not in the indexed corpus.**", or after a lead-in).
 */
export function containsRefusal(answer: string): boolean {
  return /(^|[.!?:]\s+|\n)\s*not in the indexed corpus\b/i.test(answer.replace(/[*_`]/g, "").trim());
}

/**
 * What a generated answer may claim about its sources. "grounded" requires at
 * least one citation of a retrieved passage and no citation of a passage that
 * does not exist; an uncited answer cannot be shown as a cited one.
 */
export function generatedCoverage(answer: string, passageCount: number): {
  coverage: CoverageKind;
  refused: boolean;
  valid: number[];
  invalid: number[];
} {
  const { valid, invalid } = readCitationMarkers(answer, passageCount);
  if (!valid.length && containsRefusal(answer)) return { coverage: "refused", refused: true, valid: [], invalid };
  if (!valid.length || invalid.length) return { coverage: "general", refused: false, valid, invalid };
  return { coverage: "grounded", refused: false, valid, invalid };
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

export function buildTrace(opts: {
  query: string;
  mode: RetrievalMode;
  candidates: RetrievalCandidate[];
  usedCount: number;
}): RetrievalTrace {
  return {
    query: opts.query,
    mode: opts.mode,
    candidateCount: opts.candidates.length,
    usedCount: opts.usedCount,
    candidates: opts.candidates,
  };
}
