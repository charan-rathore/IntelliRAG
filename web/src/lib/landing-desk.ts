/**
 * The data behind the landing's evidence desk and its document map.
 *
 * Nothing on the desk is illustrative. `buildDesk` runs the product's own
 * chunking, retrieval, rerank and evidence gate over the p-queue README the
 * public demo answers from, and records what happened: the passages that were
 * considered, their calibrated scores, which ones cleared the gate and why the
 * rest did not. The only authored text is each answer sentence; its quote must
 * appear verbatim in a passage the gate kept, or the build throws.
 *
 * scripts/landing-desk.ts writes the result to components/landing/desk-data.ts,
 * and landing-desk.test.ts fails when retrieval changes and the committed data
 * no longer matches, so the landing can never drift from what the product does.
 */
import { chunkDocument } from "./rag/chunking";
import { coverageTerms } from "./rag/coverage-pack";
import { retrieveFromRows, type SearchRow } from "./rag/retrieve-core";
import { CONTEXT_ABSOLUTE_FLOOR, CONTEXT_RELATIVE_FLOOR, CONTEXT_TOKEN_BUDGET } from "./rag/types";

export type DeskPassage = {
  /** Chunk ordinal in the README (its position in the document map). */
  chunk: number;
  /** The section inside the passage that best matches the question. */
  section: string;
  /** Calibrated rerank score, 0..1. */
  score: number;
  kept: boolean;
  /** Why it was kept or dropped, in a few plain words. */
  why: string;
  /** Tokens it adds to the context when kept. */
  tokenCount: number;
};

export type DeskCitation = { n: number; text: string; quote: string; chunk: number };

export type DeskRun = {
  id: string;
  question: string;
  outcome: "cited" | "refused";
  /** Passages in the index. */
  searched: number;
  /** Passages keyword search (and dense, when configured) returned. */
  candidates: number;
  /** Tokens of the passages packed into the context, and the budget. */
  tokens: number;
  budget: number;
  passages: DeskPassage[];
  /** 62% of the best score: the relative cut. */
  cut: number;
  /** The absolute floor every cited passage must clear. */
  floor: number;
  answer: DeskCitation[];
  refusal: string | null;
  /** Question words no kept passage contains. */
  missing: string[];
};

/** A passage as chunking cut it: its position, section path and size. */
export type IndexEntry = { chunk: number; heading: string; tokens: number };

/** One line of the document map: [length in characters, indent, kind, chunk]. */
export type MapLine = readonly [len: number, indent: number, kind: 0 | 1 | 2, chunk: number];

export type DeskSpec = {
  id: string;
  question: string;
  /** Answer sentences, each with the exact source words that prove it. */
  answer?: Array<{ text: string; quote: string }>;
};

const SHOWN = 6;

function normal(s: string) {
  return s.replace(/[`*]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
}

/** The heading of the section inside `text` that contains `quote`, if any. */
export function sectionOf(text: string, fallback: string, quote: string): string | null {
  let heading = fallback;
  let body = "";
  const want = normal(quote);
  for (const line of [...text.split("\n"), "# end"]) {
    const h = /^#{1,6}\s+(.+)$/.exec(line);
    if (h) {
      if (normal(body).includes(want)) return heading;
      heading = h[1]!.trim();
      body = "";
    } else body += `${line}\n`;
  }
  return null;
}

/** The heading of the section inside `text` that mentions most question terms. */
export function bestSection(text: string, fallback: string, terms: string[]): string {
  const sections: Array<{ heading: string; body: string }> = [{ heading: fallback, body: "" }];
  for (const line of text.split("\n")) {
    const h = /^#{1,6}\s+(.+)$/.exec(line);
    if (h) sections.push({ heading: h[1]!.trim(), body: "" });
    else sections[sections.length - 1]!.body += `${line}\n`;
  }
  let best = sections[0]!;
  let bestHits = -1;
  for (const s of sections) {
    const hay = `${s.heading}\n${s.body}`.toLowerCase();
    const hits = terms.filter((t) => hay.includes(t)).length;
    if (s.body.trim() && hits > bestHits) {
      best = s;
      bestHits = hits;
    }
  }
  return best.heading;
}

/** A dropped passage's reason, shortened for a row on the desk. */
export function shortWhy(reason: string | undefined, score = 0): string {
  if (!reason) return "not cited";
  if (reason.startsWith("Below relative floor")) return `under ${Math.round(CONTEXT_RELATIVE_FLOOR * 100)}% of the best`;
  if (reason.startsWith("Rejected: calibrated"))
    return score >= CONTEXT_ABSOLUTE_FLOOR ? "too few distinctive words in common" : `under the ${CONTEXT_ABSOLUTE_FLOOR} floor`;
  if (reason.startsWith("Outside the packed context")) return "over the 3-passage budget";
  if (/credential field/i.test(reason)) return "on topic, but holds no password";
  return "not cited";
}

export function rowsFor(source: string) {
  const chunks = chunkDocument(source, { filepath: "readme.md" });
  const rows: SearchRow[] = chunks.map((c) => ({
    title: "p-queue README",
    slug: "p-queue",
    indexedAt: null,
    corpusId: "desk",
    chunk: {
      id: `p:${c.ordinal}`,
      document_id: "p-queue",
      ordinal: c.ordinal,
      text: c.text,
      token_count: c.tokenCount,
      heading: c.heading,
      embedding: null,
      embedding_model: null,
      content_hash: "",
      created_at: "",
      filepath: c.filepath,
      language: c.language,
      symbol: c.symbol,
      chunk_kind: c.chunkKind,
      corpus_id: "desk",
    },
  }));
  return { chunks, rows };
}

export function buildDesk(source: string, specs: DeskSpec[]): { runs: DeskRun[]; map: MapLine[]; index: IndexEntry[] } {
  const { chunks, rows } = rowsFor(source);
  const byId = new Map(rows.map((r) => [r.chunk.id, r]));
  const runs = specs.map((spec): DeskRun => {
    const r = retrieveFromRows({
      query: spec.question,
      queryVector: null,
      mode: "keyword",
      topK: 8,
      embeddingModel: null,
      rows,
      corpusScope: { kind: "corpus", corpusId: "desk" },
      storage: { backend: "ephemeral", durable: false, denseAvailable: false, warning: null },
    });
    const terms = coverageTerms(spec.question);
    const round = (x: number) => Math.round(x * 1000) / 1000;
    const passages = r.candidates.slice(0, SHOWN).map((c): DeskPassage => {
      const row = byId.get(c.chunkId)!;
      const leaf = (c.heading ?? "p-queue").split(" > ").pop()!;
      // A cited passage is named by the section its quote sits in.
      const cited = (spec.answer ?? [])
        .map((a) => (c.usedInContext ? sectionOf(row.chunk.text, leaf, a.quote) : null))
        .find(Boolean);
      // retrieve-core fills rerank with the candidate's score when no reranker ran.
      const score = c.scores.rerank ?? c.score;
      return {
        chunk: row.chunk.ordinal,
        section: cited ?? bestSection(row.chunk.text, leaf, terms),
        score: round(score),
        kept: c.usedInContext,
        why: c.usedInContext ? "cleared the gate" : shortWhy(c.dropReason, score),
        tokenCount: row.chunk.token_count,
      };
    });
    const kept = r.candidates.filter((c) => c.usedInContext);
    const answer = (spec.answer ?? []).map((a, i): DeskCitation => {
      const hit = kept.find((c) => normal(byId.get(c.chunkId)!.chunk.text).includes(normal(a.quote)));
      if (!hit) throw new Error(`${spec.id}: quote [${i + 1}] is not in any passage the gate kept: "${a.quote}"`);
      return { n: i + 1, text: a.text, quote: a.quote, chunk: byId.get(hit.chunkId)!.chunk.ordinal };
    });
    const refused = r.evidence === "insufficient" || kept.length === 0;
    if (refused && answer.length) throw new Error(`${spec.id}: the gate refused, so it cannot have an answer`);
    if (!refused && !answer.length) throw new Error(`${spec.id}: the gate kept passages; write the answer`);
    const top = r.candidates[0]?.scores.rerank ?? 0;
    return {
      id: spec.id,
      question: spec.question,
      outcome: refused ? "refused" : "cited",
      searched: rows.length,
      candidates: r.candidateCount,
      tokens: r.contextTokens,
      budget: CONTEXT_TOKEN_BUDGET,
      passages,
      cut: round(top * CONTEXT_RELATIVE_FLOOR),
      floor: CONTEXT_ABSOLUTE_FLOOR,
      answer,
      refusal: refused ? r.evidenceNote : null,
      missing: refused ? [] : (r.coverage?.missing ?? []),
    };
  });

  // The document map: every source line, and the passage it starts in.
  const starts: number[] = [];
  let from = 0;
  for (const c of chunks) {
    const at = source.indexOf(c.text, from);
    starts.push(at === -1 ? from : at);
    if (at !== -1) from = at + 1;
  }
  const map: MapLine[] = [];
  let offset = 0;
  let inCode = false;
  let chunk = 0;
  for (const line of source.split("\n")) {
    while (chunk + 1 < starts.length && starts[chunk + 1]! <= offset) chunk++;
    const fence = /^\s*```/.test(line);
    const kind: 0 | 1 | 2 = /^#{1,6}\s/.test(line) ? 1 : inCode || fence ? 2 : 0;
    if (fence) inCode = !inCode;
    const indent = line.length - line.trimStart().length;
    map.push([Math.min(line.trimEnd().length, 120), Math.min(indent, 12), kind, chunks[chunk]?.ordinal ?? 0]);
    offset += line.length + 1;
  }
  const index = chunks.map((c): IndexEntry => ({ chunk: c.ordinal, heading: c.heading ?? "", tokens: c.tokenCount }));
  return { runs, map, index };
}

/** A printed row: its text, and the [start, length] of any cited words in it. */
export type PageRow = [text: string, mark?: [number, number]];

/**
 * The part of the README around the cited lines, wrapped to a page's width, for
 * the hero's background (evidence-field.tsx). The marks are the desk's quotes.
 */
export function buildPage(source: string, specs: DeskSpec[], width = 58): PageRow[] {
  const from = source.indexOf("#### .addAll("), to = source.indexOf("#### .clear()");
  const quotes = specs.flatMap((s) => s.answer ?? []).map((a) => a.quote);
  const rows: PageRow[] = [];
  for (const raw of source.slice(from, to).split("\n")) {
    if (/^\s*```/.test(raw)) continue;
    const line = raw.replace(/\t/g, "  ").replace(/`/g, "").trimEnd();
    const spans = quotes.map((q) => [line.indexOf(q), q.length] as const).filter(([at]) => at >= 0);
    let at = 0;
    do {
      let end = Math.min(line.length, at + width);
      if (end < line.length) { const cut = line.lastIndexOf(" ", end); if (cut > at) end = cut; }
      const span = spans.map(([a, n]) => [Math.max(a, at), Math.min(a + n, end)] as const).find(([a, b]) => b > a);
      const text = line.slice(at, end);
      rows.push(span ? [text, [span[0] - at, span[1] - span[0]]] : [text]);
      at = line[end] === " " ? end + 1 : end;
    } while (at < line.length);
  }
  return rows;
}

/**
 * The two runs the desk plays: one the README answers, one it refuses. Both
 * questions come from the hero's prompts and the repo-support eval.
 */
export const DESK_SPECS: DeskSpec[] = [
  {
    id: "answered",
    question: "Does onIdle wait for tasks that are already running?",
    answer: [
      {
        text: "Yes. `.onIdle()` settles only once the queue is empty and every promise has completed.",
        quote: "Returns a promise that settles when the queue becomes empty, and all promises have completed",
      },
      {
        text: "`.onEmpty()` is the one that can settle while tasks are still running.",
        quote: ".onEmpty merely signals that the queue is empty, but it could mean that some promises haven't completed yet",
      },
    ],
  },
  { id: "refused", question: "What exact production database password does this repository specify?" },
];
