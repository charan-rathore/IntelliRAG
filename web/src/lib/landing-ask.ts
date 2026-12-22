/**
 * The hero's question box, answered in the visitor's browser. It is the same
 * retrieval, evidence gate and quoting the lab runs, over one document cut at
 * its headings. No server, no model, nothing sent anywhere, so it also works
 * on a file the visitor drops in. Loaded only when someone asks.
 */
import { rowsFor } from "./landing-desk";
import { extractiveAnswer } from "./rag/extractive";
import { retrieveFromRows, type SearchRow } from "./rag/retrieve-core";

export type Quote = { heading: string | null; text: string };
export type AskResult = {
  outcome: "found" | "refused";
  /** What settles it, word for word, from the best section only. */
  quotes: Quote[];
  /** Words the question is about that the document never uses. */
  absent: string[];
  /** Sections the document was cut into. */
  sections: number;
};

let cached: { source: string; rows: SearchRow[] } | null = null;

export function askDocument(source: string, question: string): AskResult {
  if (cached?.source !== source) cached = { source, rows: rowsFor(source, { clauses: true, sections: true }).rows };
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
  const sections = cached.rows.length;
  const kept = r.candidates.filter((c) => c.usedInContext);
  if (r.evidence === "insufficient" || !kept.length) return { outcome: "refused", quotes: [], absent: r.absentTerms, sections };
  // One section answers one question here; the runner-up is noise.
  const said = extractiveAnswer(question, kept.slice(0, 1), { maxPoints: 2 }).split("\n---\n")[0]!;
  const quotes = [...said.matchAll(/^- (?:(?:\*\*(.+?)\*\*|`([^`]+)`): )?(.+?) \[Source \d+\]$/gm)].map((m) => ({ heading: m[1] ?? m[2] ?? null, text: m[3]! }));
  return quotes.length ? { outcome: "found", quotes, absent: [], sections } : { outcome: "refused", quotes: [], absent: [], sections };
}

export type FileLine = { n: number; text: string; hit?: true };
const plain = (s: string) => s.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/<[^>]+>/g, "").replace(/^\s*>\s?|[`*_\\]/g, "").replace(/\s+/g, " ").trim().toLowerCase();

/** The file around the quoted lines, numbered as in the repo, so the quote can be seen where it lives. */
export function windowOn(source: string, quotes: Quote[], size = 13): FileLine[] {
  const lines = source.split("\n"), bare = lines.map(plain);
  const hits = new Set<number>();
  for (const q of quotes) {
    const want = plain(q.text), under = q.heading ? bare.findIndex((l) => l.startsWith("#") && l.includes(plain(q.heading!))) : -1;
    const on = (l: string) => l.length > 7 && (l.includes(want) || want.includes(l) || l.includes(want.slice(0, 48)));
    let at = bare.findIndex((l, i) => i > under && on(l));
    if (at < 0) at = bare.findIndex(on);
    // A sentence set over several lines is marked on each of them.
    for (; at >= 0 && at < bare.length && bare[at] && (hits.size < 4) && on(bare[at]!); at++) hits.add(at);
  }
  const first = hits.size ? Math.min(...hits) : 0;
  const from = Math.max(0, Math.min(lines.length - size, first - 4));
  return lines.slice(from, from + size).map((text, i) => ({ n: from + i + 1, text, ...(hits.has(from + i) ? { hit: true as const } : {}) }));
}
