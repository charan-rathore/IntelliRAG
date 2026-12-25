/**
 * The hero's question box, answered in the visitor's browser. It is the same
 * retrieval, evidence gate and quoting the lab runs, over one document cut at
 * its headings. No server, no model, nothing sent anywhere, so it also works
 * on a file the visitor drops in. Loaded only when someone asks.
 */
import { inTheirNames, namesIn, type Names } from "./option-names";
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
  /** How much of what was asked the quote and its section say, 0 to 1. Only for a whole set of docs. */
  sure?: number;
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

let cached: { source: string; rows: SearchRow[]; vocab: Set<string>; rare: (t: string) => number; names: Names } | null = null;
/** The rarer a word is in these docs, the more it says that a section uses it. */
function rarity(rows: SearchRow[]): (t: string) => number {
  const seen = new Map<string, number>();
  for (const r of rows) for (const t of new Set(contentTokens(`${r.chunk.heading ?? ""} ${r.chunk.text}`))) seen.set(t, (seen.get(t) ?? 0) + 1);
  const score = (n: number) => Math.log(1 + (rows.length - n + 0.5) / (n + 0.5));
  // In a README of a few sections every word is common. It still counts for something.
  return (t) => Math.max(score(seen.get(t) ?? 0), score(0) * 0.25);
}
/** "Set a timeout" is about the timeout. A section that sets something else doesn't answer it. */
const DOING = new Set(contentTokens("set get use make do add change run put enable disable configure create start turn give let allow want need find handle work happen"));
/** Words people put round a question. A section that shares only these is about something else. */
const ROUND = new Set(contentTokens("feature request question bug issue feat enhancement way ways possible possibility feasible add adding example examples script some any every correct correctly proper properly specific specifically there anyone really actually exactly try trying want need know tell give doubt consider suggest suggestion support supported use used using usage get getting got make making happen happens seem seems handle handling doesn don didn isn cannot poll someone something anything everything thing things like deal reason through while instead because always never still even able via etc explicitly automatically flag flags option options setting settings parameter parameters argument arguments method methods function command commands set sets setting"));
/** The share of the question a quote settles, each word counting by how rare it is. Measured in eval/wild-repos. */
function sureOf(question: string, name: string, quotes: Quote[], section: string, rare: (t: string) => number): number {
  const own = new Set(contentTokens(name.split("/").pop()!.replace(/[-_.]/g, " "))), asked = [...new Set(contentTokens(question))].filter((t) => !own.has(t)), about = asked.filter((t) => !ROUND.has(t));
  const worth = (t: string) => rare(t) * (ROUND.has(t) ? 0.15 : 1), all = asked.reduce((n, t) => n + worth(t), 0);
  if (!all) return 1;
  // The entry for the very thing that was named: "--port", "maxAge", "cJSON_Parse".
  if (quotes.some((q) => q.heading && /^[^\s]*[-_.()A-Z][^\s]*$/.test(q.heading.replace(/`/g, "")) && question.toLowerCase().includes(q.heading.replace(/`|\(.*$/g, "").toLowerCase()))) return 1;
  // "Cancel" is answered by "cancellation".
  const has = (text: string) => { const all = new Set(contentTokens(text)), long = [...all].filter((t) => t.length > 5); return { has: (t: string) => all.has(t) || (t.length > 5 && long.some((l) => l.startsWith(t) || t.startsWith(l))) || (t.length > 3 && (all.has(t.slice(0, -1)) || all.has(`${t}e`))) }; };
  const said = has(quotes.map((q) => `${q.heading ?? ""} ${q.text}`).join(" ")), near = has(section);
  const line = asked.reduce((n, t) => n + (said.has(t) ? worth(t) : 0), 0) / all, round = asked.reduce((n, t) => n + (said.has(t) || near.has(t) ? worth(t) : 0), 0) / all;
  // "How do I compare two objects?" isn't answered by a line about two objects that never compares them.
  const act = contentTokens(/\b(?:how (?:do|can|could|should|would) (?:i|we|you|one)|how to|(?:can|could) (?:i|we|you)|possible to|way to)\s+(?:\w+ly\s+)?([a-z]+)/i.exec(question)?.[1] ?? "").find((t) => !ROUND.has(t) && !DOING.has(t));
  // One shared word out of several is how a coincidence looks.
  const held = (about.length > 1 && about.filter((t) => said.has(t)).length < 2) || (act && !said.has(act) && !near.has(act)) ? 0.6 : 1;
  return line * held + 0.35 * (round - line * held);
}

/**
 * Over a whole set of docs many sections use the right words, and the one
 * named after them is usually the one that explains. The match still leads.
 */
function namedAfter<T extends { heading: string | null; score: number }>(kept: T[], question: string): T[] {
  const asked = new Set(contentTokens(question));
  const worth = (c: T) => { const name = new Set(contentTokens((c.heading ?? "").replace(/[._-]/g, " "))); let n = 0; for (const t of asked) if (name.has(t)) n++; return c.score * (1 + (n / Math.max(1, asked.size)) * 0.9 + (n ? (n / name.size) * 0.35 : 0)); };
  return [...kept].sort((a, b) => worth(b) - worth(a));
}

export function aboutIt(question: string): (text: string) => boolean {
  const thing = contentTokens(question).filter((t) => !DOING.has(t));
  if (!thing.length || !contentTokens(question).some((t) => DOING.has(t))) return () => true;
  return (text) => { const has = new Set(contentTokens(text)); return thing.some((t) => has.has(t)); };
}

// Match whole version components from the major number. 3.13.10
// is part of the 3.13 series, but does not establish 3.1 or 3.13.1.
export function missingVersions(source: string, question: string): string[] {
  const requested = [...question.matchAll(/(?<!\d\.)\bv?(\d+\.\d+(?:\.\d+)?)\b/gi)].map((m) => m[1]!);
  if (!requested.length) return [];
  const versions = new Set<string>();
  for (const match of source.matchAll(/\bv?(\d+\.\d+)(?:\.(\d+))?\b/gi)) {
    versions.add(match[1]!);
    if (match[2]) versions.add(match[1] + "." + match[2]);
  }
  return requested.filter((v) => !versions.has(v));
}

/** "Dont" typed without its apostrophe isn't a word the README should have mentioned. */
const UNSPELT = /^(?:do|does|did|ca|could|wo|would|should|is|are|was|have|has)nt$|^(?:im|ive|youre|whats|thats)$/i;
/** Below this a quote is the closest line, not the answer. */
export const SURE = 0.4;

export function askDocument(source: string, asked: string, name?: string, many = false): AskResult {
  let question = plainQuestion(asked);
  if (cached?.source !== source) { const { rows } = rowsFor(titled(source), { clauses: true, sections: true }); cached = { source, rows, vocab: new Set(contentTokens(source)), rare: rarity(rows), names: namesIn(source) }; }
  const absent = missingVersions(source, question);
  if (absent.length) return { outcome: "refused", quotes: [], absent, sections: cached.rows.length };
  const usual = usualAsk(source, question, name);
  if (usual) return { outcome: usual.length ? "found" : "refused", quotes: usual, absent: [], sections: cached.rows.length };
  question = inTheirNames(question, cached.names);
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
  if (r.evidence === "insufficient" || !kept.length) return { outcome: "refused", quotes: [], absent: r.absentTerms.filter((w) => !UNSPELT.test(w)), sections };
  // One document and no history of what people meant by a word, so a question about something else can be told apart.
  const other = otherSubject(question, cached.vocab);
  if (other.length) return { outcome: "refused", quotes: [], absent: other.map((t) => question.match(new RegExp(`\\b${t}\\w*`, "i"))?.[0] ?? t), sections };
  // One section answers one question here; the runner-up is noise.
  const best = many ? namedAfter(kept, question) : kept;
  const quoted = (c: (typeof kept)[number]) => {
    const said = extractiveAnswer(question, [c], { maxPoints: 2 }).split("\n---\n")[0]!;
    return [...said.matchAll(/^- (?:(?:\*\*(.+?)\*\*|`([^`]+|\[`[^`]+`\]\([^)]*\))`): )?(.+?) \[Source \d+\]$/gm)].map((m) => ({ heading: (m[1] ?? m[2])?.replace(/\[`?([^\]`]+)`?\]\([^)]*\)/g, "$1") ?? null, text: readable(m[3]!) })).filter((q) => /[a-z]{3}|(?:(?!\p{Script=Latin})\p{L}){2}/iu.test(q.text));
  };
  let from = best[0]!, quotes = quoted(from), sure = many ? sureOf(question, name ?? "", quotes, `${from.heading ?? ""} ${from.text}`, cached.rare) : 1;
  // The best-ranked section may only brush past the question while the next one says it outright.
  if (many && sure < SURE) for (const c of best.slice(1, 4)) {
    const q = quoted(c), s = q.length ? sureOf(question, name ?? "", q, `${c.heading ?? ""} ${c.text}`, cached.rare) : 0;
    if (s >= 0.7 && s > sure + 0.1) { from = c; quotes = q; sure = s; }
  }
  if (quotes[0]) quotes[0].text = withInstruction(source, question, quotes[0].text);
  const near = many ? { from: from.text, sure, near: best.filter((c) => c !== from).slice(0, 4).map((c) => ({ heading: c.heading, text: c.text })) } : {};
  return quotes.length ? { outcome: "found", quotes, absent: [], sections, ...near } : { outcome: "refused", quotes: [], absent: [], sections };
}

export type FileLine = { n: number; text: string; hit?: true };
const plain = (s: string) => s.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/<[^>]+>/g, "").replace(/^\s*>\s?|[`*_\\]/g, "").replace(/\s+/g, " ").trim().toLowerCase();

/** Letters and digits only, so a quote is found however it was wrapped or marked up. */
export const bones = (s: string) => s.replace(/&copy;/g, "\u00a9").replace(/\[([^\]]+)\](?:\([^)]*\)|\[[^\]]*\])/g, "$1").replace(/<\/?[a-z]\w*(?:\s+[\w:-]+=(?:"[^"]*"|'[^']*'))+\s*\/?>/gi, "").replace(/<(\/?[a-z]\w*)\b[^>@:]*>/gi, "").toLowerCase().replace(/[^\p{L}\p{N}\u00a9]/gu, "");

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
