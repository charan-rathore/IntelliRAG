/**
 * The hero's question box, answered in the visitor's browser. It is the same
 * retrieval, evidence gate and quoting the lab runs, over one document cut at
 * its headings. No server, no model, nothing sent anywhere, so it also works
 * on a file the visitor drops in. Loaded only when someone asks.
 */
import { rowsFor } from "./landing-desk";
import { usualAsk, type Quote } from "./readme-asks";
import { extractiveAnswer } from "./rag/extractive";
import { otherSubject } from "./rag/foreign-name";
import { plainQuestion } from "./rag/plain-question";
import { retrieveFromRows, type SearchRow } from "./rag/retrieve-core";
import { contentTokens } from "./rag/text";

export type { Quote } from "./readme-asks";
export type AskResult = {
  outcome: "found" | "refused";
  /** What settles it, word for word, from the best section only. */
  quotes: Quote[];
  /** Words the question is about that the document never uses. */
  absent: string[];
  /** The other sections that cleared the bar, when a whole set of docs was asked. */
  near?: Array<{ heading: string | null; text: string }>;
  /** The section the quotes came from, so they can be found there and not at an earlier copy. */
  from?: string;
  /** Sections the document was cut into. */
  sections: number;
};

/** Badges, link definitions and spacer entities say nothing once they're out of the page. */
const readable = (t: string) => t.replace(/\[[^\]]+\]:\s*\S+/g, " ").replace(/\[!\[[^\]]*\](?:\([^)]*\)|\[[^\]]*\])\](?:\([^)]*\)|\[[^\]]*\])/g, " ").replace(/!?\[\s*\]\([^)]*\)/g, " ").replace(/&nbsp;|&emsp;|&ensp;/g, " ").replace(/\s+/g, " ").trim();

/** Many READMEs set their titles in HTML to centre them. Read as titles, they stop running into the sentence below. */
const titled = (source: string) => source.replace(/^[ \t]*<h([1-6])\b[^>]*>(.*?)<\/h\1>[ \t]*$/gim, (all, n: string, words: string) => (/[a-z0-9]/i.test(words.replace(/<[^>]+>/g, "")) ? `${"#".repeat(+n)} ${words.replace(/<[^>]+>/g, "").trim()}` : all));

const DO = /^(?:use|call|set|pass|run|add|create|install|import|enable|disable|configure|wrap|provide|specify|open|choose|start|stop|write|make|define|put|to \w+)\b/i;
/**
 * "How do I cancel a task?" is answered by the sentence that says what to do.
 * When the quote is the one after it, the instruction is put back in front.
 */
export function withInstruction(source: string, question: string, text: string): string {
  if (!/^\W*(?:how|what'?s the way|(?:is there|what is) (?:a|the) way)\b/i.test(question) || DO.test(text.replace(/^\W+/, ""))) return text;
  const want = bones(text);
  for (const block of source.replace(/^\s*(```|~~~)[\s\S]*?^\s*\1.*$/gm, "\n\n").split(/\n\s*\n|\n(?=\s*(?:[-*+]|\d+\.) )/)) {
    if (!bones(block).includes(want)) continue;
    const said = block.replace(/^\s*(?:[-*+>]|\d+\.)\s+/, "").replace(/\s+/g, " ").trim().split(/(?<=[.!?])\s+(?=[A-Z`"'(])/), at = said.findIndex((x) => bones(x).includes(want.slice(0, 40)));
    const before = readable(said[at - 1] ?? "");
    if (at > 0 && DO.test(before.replace(/^\W+/, "")) && before.length + text.length < 340) return `${before} ${text}`;
    return text;
  }
  return text;
}

let cached: { source: string; rows: SearchRow[]; vocab: Set<string> } | null = null;

/**
 * Over a whole set of docs many sections use the right words, and the one
 * named after them is usually the one that explains. The match still leads.
 */
function namedAfter<T extends { heading: string | null; score: number }>(kept: T[], question: string): T[] {
  const asked = new Set(contentTokens(question));
  const worth = (c: T) => { const name = new Set(contentTokens((c.heading ?? "").replace(/[._-]/g, " "))); let n = 0; for (const t of asked) if (name.has(t)) n++; return c.score * (1 + (n / Math.max(1, asked.size)) * 0.9 + (n ? (n / name.size) * 0.35 : 0)); };
  return [...kept].sort((a, b) => worth(b) - worth(a));
}

/** "Set a timeout" is about the timeout. A section that sets something else doesn't answer it. */
const DOING = new Set(contentTokens("set get use make do add change run put enable disable configure create start turn give let allow want need find handle work happen"));
export function aboutIt(question: string): (text: string) => boolean {
  const thing = contentTokens(question).filter((t) => !DOING.has(t));
  if (!thing.length || !contentTokens(question).some((t) => DOING.has(t))) return () => true;
  return (text) => { const has = new Set(contentTokens(text)); return thing.some((t) => has.has(t)); };
}

export function askDocument(source: string, asked: string, name?: string, many = false): AskResult {
  const question = plainQuestion(asked);
  if (cached?.source !== source) cached = { source, rows: rowsFor(titled(source), { clauses: true, sections: true }).rows, vocab: new Set(contentTokens(source)) };
  const usual = usualAsk(source, question, name);
  if (usual) return { outcome: usual.length ? "found" : "refused", quotes: usual, absent: [], sections: cached.rows.length };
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
  const about = aboutIt(question), kept = r.candidates.filter((c) => c.usedInContext && about(`${c.heading ?? ""}\n${c.text}`));
  if (r.evidence === "insufficient" || !kept.length) return { outcome: "refused", quotes: [], absent: r.absentTerms, sections };
  // One document and no history of what people meant by a word, so a question about something else can be told apart.
  const other = otherSubject(question, cached.vocab);
  if (other.length) return { outcome: "refused", quotes: [], absent: other.map((t) => question.match(new RegExp(`\\b${t}\\w*`, "i"))?.[0] ?? t), sections };
  // One section answers one question here; the runner-up is noise.
  const best = many ? namedAfter(kept, question) : kept, near = many ? { from: best[0]!.text, near: best.slice(1, 5).map((c) => ({ heading: c.heading, text: c.text })) } : {};
  const said = extractiveAnswer(question, best.slice(0, 1), { maxPoints: 2 }).split("\n---\n")[0]!;
  const quotes = [...said.matchAll(/^- (?:(?:\*\*(.+?)\*\*|`([^`]+|\[`[^`]+`\]\([^)]*\))`): )?(.+?) \[Source \d+\]$/gm)].map((m) => ({ heading: (m[1] ?? m[2])?.replace(/\[`?([^\]`]+)`?\]\([^)]*\)/g, "$1") ?? null, text: readable(m[3]!) })).filter((q) => /[a-z]{3}/i.test(q.text));
  if (quotes[0]) quotes[0].text = withInstruction(source, question, quotes[0].text);
  return quotes.length ? { outcome: "found", quotes, absent: [], sections, ...near } : { outcome: "refused", quotes: [], absent: [], sections };
}

export type FileLine = { n: number; text: string; hit?: true };
const plain = (s: string) => s.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/<[^>]+>/g, "").replace(/^\s*>\s?|[`*_\\]/g, "").replace(/\s+/g, " ").trim().toLowerCase();

/** Letters and digits only, so a quote is found however it was wrapped or marked up. */
export const bones = (s: string) => s.replace(/&copy;/g, "\u00a9").replace(/\[([^\]]+)\](?:\([^)]*\)|\[[^\]]*\])/g, "$1").replace(/<(\/?[a-z]\w*)\b[^>@:]*>/gi, "").toLowerCase().replace(/[^a-z0-9\u00a9]/g, "");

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
  // "MIT" is too short to look for inside other lines, and an email or link is quoted without its brackets.
  if (!hits.size) for (const q of quotes) {
    const want = bones(q.text), all = lines.map(bones);
    const at = [(l: string) => l === want, (l: string) => want.length > 11 && (l.includes(want) || (l.length > 11 && want.includes(l)))].map((is) => all.length - 1 - [...all].reverse().findIndex(is)).find((i) => i < all.length);
    if (want && at !== undefined) hits.add(at);
  }
  const first = hits.size ? Math.min(...hits) : 0;
  const from = Math.max(0, Math.min(lines.length - size, first - 4));
  return lines.slice(from, from + size).map((text, i) => ({ n: from + i + 1, text, ...(hits.has(from + i) ? { hit: true as const } : {}) }));
}
