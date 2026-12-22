/**
 * The hero's question box, answered in the visitor's browser. It is the same
 * retrieval, evidence gate and quoting the lab runs, over one short document
 * cut at its headings. No server, no model, nothing sent anywhere. Loaded
 * only when someone asks (paper-scene.tsx).
 */
import { rowsFor } from "./landing-desk";
import { extractiveAnswer } from "./rag/extractive";
import { retrieveFromRows, type SearchRow } from "./rag/retrieve-core";

export type AskResult = {
  outcome: "found" | "refused";
  /** The sentences that answer it, word for word, best clause only. */
  quotes: string[];
  /** Words the question is about that the document never uses. */
  absent: string[];
};

let cached: { source: string; rows: SearchRow[] } | null = null;

export function askDocument(source: string, question: string): AskResult {
  if (cached?.source !== source) cached = { source, rows: rowsFor(source, { clauses: true }).rows };
  const r = retrieveFromRows({
    query: question,
    queryVector: null,
    mode: "keyword",
    topK: 8,
    embeddingModel: null,
    rows: cached.rows,
    corpusScope: { kind: "corpus", corpusId: "desk" },
    storage: { backend: "ephemeral", durable: false, denseAvailable: false, warning: null },
  });
  const kept = r.candidates.filter((c) => c.usedInContext);
  if (r.evidence === "insufficient" || !kept.length) return { outcome: "refused", quotes: [], absent: r.absentTerms };
  // One clause answers a question about a contract; the runner-up is noise here.
  const quotes = [...extractiveAnswer(question, kept.slice(0, 1), { maxPoints: 2 }).split("\n---\n")[0]!.matchAll(/^- (?:\*\*.+?\*\*: )?(.+?) \[Source \d+\]$/gm)].map((m) => m[1]!);
  return quotes.length ? { outcome: "found", quotes, absent: [] } : { outcome: "refused", quotes: [], absent: [] };
}

/** The document as the page sets it: a title, an opening, then numbered clauses of whole sentences. */
export type Clause = { title: string; sentences: string[] };
export function clausesOf(source: string): { title: string; intro: string[]; clauses: Clause[] } {
  const sentences = (s: string) => s.trim().split(/(?<=[.!?])\s+/).filter(Boolean);
  const [head, ...rest] = source.trim().split(/\n(?=## )/);
  const [title, ...intro] = head!.split("\n");
  return {
    title: title!.replace(/^# /, ""),
    intro: sentences(intro.join(" ")),
    clauses: rest.map((c) => {
      const [t, ...body] = c.split("\n");
      return { title: t!.replace(/^## /, ""), sentences: sentences(body.join(" ")) };
    }),
  };
}

/** The questions the hero plays. The verdict is written by us; the lines it points at are the engine's. */
export const HERO_ASKS = [
  { question: "Can I have a cat?", verdict: "Yes, one cat." },
  { question: "Who fixes the boiler?", verdict: "The landlord, within 3 working days." },
  { question: "Is there a parking space?", verdict: "It doesn't say." },
] as const;
