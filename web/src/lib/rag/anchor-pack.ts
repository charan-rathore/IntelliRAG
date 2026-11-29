/**
 * Anchor-guided, score-allocated sentence packing under a token budget.
 *
 * Problem: rank packing keeps whole chunks (filler included) and coverage
 * packing picks paragraph spans by aspect gain. Both work at paragraph
 * granularity. StitchRAG (arXiv:2611.22766) compresses each retrieved
 * passage to just the sentences that carry evidence, sizing each passage's
 * retention by its estimated relevance, and reports consistent gains over
 * selection and compression baselines on five QA benchmarks. This module is
 * the model-free adaptation of that idea for this pipeline:
 *
 *  - dynamic per-passage retention: the remaining budget is split across
 *    supported sources in proportion to their calibrated reranker score
 *    (the paper's P(Z=1)·u(r) closed form, with the calibrated score as the
 *    relevance-probability proxy — no LLM probe at query time);
 *  - hybrid anchors: distinctive query terms (coverage-pack.ts) plus
 *    answer-type anchors — a number for "how many/much", a capitalised
 *    identifier for "who/which", a quoted string for quoted questions —
 *    the paper's answer-candidate anchors without an extraction model;
 *  - sentence-level retention: anchor-bearing sentences are kept verbatim,
 *    in original order, up to the passage's allocation.
 *
 * The diffusion re-stitching step is NOT adapted: it needs a generative
 * model, and generation-side readability is out of scope for retrieval
 * measurement. Kept sentences are verbatim pieces of the source but no
 * longer one contiguous span, so a quote that straddles a sentence break is
 * not preserved — the eval scores exactly this.
 *
 * Invariants kept from coverage-pack.ts:
 *  - the refusal decision is untouched (the caller gates first);
 *  - the top supported chunk stays whole as the anchor of last resort:
 *    fragmenting the most likely answer home is the dominant failure
 *    without it (coverage-pack seed; StitchRAG's anchor-preservation
 *    ablation);
 *  - secondary (unsupported) candidates earn no relevance credit: they can
 *    supply a sentence only for a question term nothing packed covers yet;
 *  - code fences are never split and a heading never stands alone
 *    (paragraphUnits).
 */
import { contentTokens, estimateTokens, tokenSetMatches } from "./text";
import {
  coverageReportOf,
  coverageTerms,
  paragraphUnits,
  type CoveragePackInput,
  type CoverageReport,
} from "./coverage-pack";
import type { RetrievedChunk } from "./types";

export type AnchorPackInput = CoveragePackInput & { query: string };

/** Answer-type anchors derived from the question's wording, no model. */
export type AnswerHints = { numeric: boolean; named: boolean; quoted: string[] };

export function answerHints(query: string): AnswerHints {
  const q = query.toLowerCase();
  const quoted = [...query.matchAll(/["'`]([^"'`]{2,60})["'`]/g)].map((m) => m[1]!.toLowerCase());
  return {
    numeric:
      /\bhow (many|much|often|long|fast|big)\b/.test(q) ||
      /\bwhat (number|amount|size|limit|rate|count|capacity|timeout|concurrency|throughput|latency|percentage|ratio)\b/.test(q),
    named:
      /\bwho\b/.test(q) ||
      /\bwhich (function|class|method|module|library|option|flag|setting|parameter|command|api|file|package)\b/.test(q),
    quoted,
  };
}

const NUMBER_ANCHOR = /\d/;
const CAPITAL_ANCHOR = /\b(?:[A-Z][a-z0-9]+){2,}\b|\b[A-Z]{2,}\b/;
/** A type anchor adds a small bonus below one idf-weighted query-term hit. */
const TYPE_BONUS = 0.25;
const QUOTED_BONUS = 0.5;

/** Verbatim sentence units of a chunk: paragraphs stay whole when fenced or short, else split on sentence ends. */
export function sentenceUnits(text: string): string[] {
  const units: string[] = [];
  for (const [a, b] of paragraphUnits(text)) {
    const para = text.slice(a, b).trim();
    if (!para) continue;
    if (/^\s*```/m.test(para) || estimateTokens(para) <= 40) {
      units.push(para);
      continue;
    }
    for (const s of para.split(/(?<=[.!?])\s+(?=[A-Z0-9"`*\-])/)) {
      const t = s.trim();
      if (t) units.push(t);
    }
  }
  return units;
}

type Unit = { text: string; cost: number; gain: number; order: number; terms: Set<string> };
type Src = { chunk: RetrievedChunk; primary: boolean; units: Unit[]; seeded: boolean };

export function packByAnchors(input: AnchorPackInput): { packed: RetrievedChunk[]; report: CoverageReport } {
  const terms = [...new Set(input.terms)];
  const rawW = terms.map((t) => input.idf.get(t) ?? 1);
  const wSum = rawW.reduce((s, x) => s + x, 0) || 1;
  const weight = new Map(terms.map((t, i) => [t, rawW[i]! / wSum]));
  const hints = answerHints(input.query);
  const maxSources = input.maxSources ?? 4;

  const sources: Src[] = input.pool.map((chunk) => {
    const units: Unit[] = [];
    sentenceUnits(chunk.text).forEach((text, order) => {
      const doc = new Set(contentTokens(text));
      const hit = new Set(terms.filter((t) => tokenSetMatches(t, doc)));
      let gain = 0;
      for (const t of hit) gain += weight.get(t) ?? 0;
      if (hints.numeric && NUMBER_ANCHOR.test(text)) gain += TYPE_BONUS;
      if (hints.named && CAPITAL_ANCHOR.test(text)) gain += TYPE_BONUS;
      if (hints.quoted.some((q) => text.toLowerCase().includes(q))) gain += QUOTED_BONUS;
      if (gain > 0) units.push({ text, cost: estimateTokens(text), gain, order, terms: hit });
    });
    return { chunk, primary: input.primary.has(chunk.chunkId), units, seeded: false };
  });

  let budget = input.budget;
  const covered = new Set<string>();
  const seedId = input.seed?.[0];
  const seed = seedId ? sources.find((s) => s.chunk.chunkId === seedId && s.primary) : undefined;
  const coveredIn = (text: string) => {
    const doc = new Set(contentTokens(text));
    return terms.filter((t) => tokenSetMatches(t, doc));
  };

  // Anchor of last resort: the top supported chunk packed whole.
  if (seed && seed.chunk.tokenCount <= budget) {
    seed.seeded = true;
    budget -= seed.chunk.tokenCount;
    for (const t of coveredIn(seed.chunk.text)) covered.add(t);
  }

  // Dynamic retention: split the remaining budget across supported sources in
  // proportion to calibrated score, keep their best anchor sentences.
  const selected = new Map<Src, Unit[]>();
  const rest = sources.filter((s) => s.primary && !s.seeded && s.units.length);
  const splitBudget = budget;
  const scoreSum = rest.reduce((n, s) => n + Math.max(0, s.chunk.score), 0);
  for (const s of rest.slice(0, Math.max(0, maxSources - (seed?.seeded ? 1 : 0)))) {
    let room = scoreSum > 0 ? (splitBudget * Math.max(0, s.chunk.score)) / scoreSum : 0;
    const picked: Unit[] = [];
    for (const u of [...s.units].sort((a, b) => b.gain / b.cost - a.gain / a.cost)) {
      if (u.cost > room) continue;
      room -= u.cost;
      picked.push(u);
    }
    if (!picked.length) continue;
    selected.set(s, picked);
    budget -= picked.reduce((n, u) => n + u.cost, 0);
    for (const u of picked) for (const t of u.terms) covered.add(t);
  }

  // Small-to-big fill: leftover budget goes to the best remaining primary
  // sentences (including ones the allocation skipped in packed sources), then
  // to secondary sentences that cover a still-missing term.
  if (budget > 0 && (seed?.seeded || selected.size)) {
    const flat: { s: Src; u: Unit; effGain: number }[] = [];
    for (const s of sources) {
      if (s.seeded) continue;
      const picked = new Set(selected.get(s) ?? []);
      for (const u of s.units) {
        if (picked.has(u)) continue;
        const effGain = s.primary ? u.gain : [...u.terms].filter((t) => !covered.has(t)).reduce((g, t) => g + (weight.get(t) ?? 0), 0);
        if (effGain > 0) flat.push({ s, u, effGain });
      }
    }
    flat.sort((a, b) => b.effGain / b.u.cost - a.effGain / a.u.cost);
    for (const { s, u, effGain } of flat) {
      if (u.cost > budget) continue;
      if (!selected.has(s) && (selected.size + (seed?.seeded ? 1 : 0)) >= maxSources) continue;
      if (effGain <= 0) continue;
      (selected.get(s) ?? selected.set(s, []).get(s)!).push(u);
      budget -= u.cost;
      for (const t of u.terms) covered.add(t);
    }
  }

  const packed: RetrievedChunk[] = [];
  for (const s of sources) {
    if (s.seeded) packed.push({ ...s.chunk, rank: packed.length + 1 });
    else if (selected.has(s)) {
      const arr = selected.get(s)!.sort((a, b) => a.order - b.order);
      const text = arr.map((u) => u.text).join("\n");
      packed.push({ ...s.chunk, text, tokenCount: estimateTokens(text), rank: packed.length + 1 });
    }
  }

  return { packed, report: coverageReportOf(packed, terms, input.idf, input.budget) };
}

export { coverageTerms };
