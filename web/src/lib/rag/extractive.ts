import type { RetrievedChunk } from './types';
import { contentTokens, stemToken } from './text';

/**
 * An answer without a model: the sentences of the packed sources that speak
 * to the question, under the API name or heading they belong to, each cited,
 * plus the one code example that matches best. Every word is the source's;
 * nothing is paraphrased. It used to paste whole packed windows, raw Markdown
 * and all, which read as noise.
 */
/** Separates the quoted answer from the verbatim packed passages. */
export const PASSAGES_DIVIDER = '\n\n---\nFull passages, verbatim:\n\n';

interface Unit { kind: 'sentence' | 'code'; text: string; heading: string | null; source: number; order: number }

const cleanInline = (s: string) =>
  s
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\((?:#|https?:)[^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/** Braces, arrows or a statement's semicolon outside `backticks`: a line of code, wherever the fence went. */
const codeOutsideTicks = (s: string) => /[{};]\s*$|=>|[{}].*[{};(]|\)\s*\{/.test(s.replace(/`[^`]*`/g, ''));
const CODEISH = /(;\s*$|=>|^\s*\/\/|^\s*(const|let|var|await|import|export|return|function|class|if|for|try|catch|\}|\{)\b|^\s*[\w$.]+\([^)]*\);?\s*$)/;

/**
 * A packed window can begin inside a code block (chunks split anywhere), which
 * flips every fence after it. With an odd number of fences, the window began
 * in code if the lines before its first fence read as code.
 */
function startsInCode(lines: string[]): boolean {
  const fences = lines.filter((l) => /^\s*(```|~~~)/.test(l)).length;
  if (fences % 2 === 0) return false;
  const first = lines.findIndex((l) => /^\s*(```|~~~)/.test(l));
  const before = lines.slice(0, first).filter((l) => l.trim());
  if (!before.length) return false;
  return before.filter((l) => CODEISH.test(l)).length >= before.length / 2;
}

/**
 * An options table is where a flag, a setting or a limit is explained, so its
 * rows are quoted like sentences: "`--port`: Port the server listens on". The
 * header names the columns and the rule under it says nothing; neither is one.
 */
function tableRow(line: string, next: string | undefined): string | null {
  const rule = (l: string | undefined) => !!l && /^\s*\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);
  if (rule(line) || rule(next)) return null;
  const cells = line.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => cleanInline(c.replace(/\\\|/g, '|')).trim()).filter((c) => c && !/^[-–—]$/.test(c));
  // One cell, or cells of ticks and numbers, is data without a statement in it.
  return cells.length > 1 && cells.slice(1).some((c) => /[a-z]{3,}\s+\S*[a-z]{2}/i.test(c)) ? `${cells[0]}: ${cells.slice(1).join('; ')}` : null;
}

function unitsOf(text: string, source: number, start: number): Unit[] {
  const out: Unit[] = [];
  let heading: string | null = null;
  const all = text.split('\n');
  let code: string[] | null = startsInCode(all) ? [] : null;
  let para: string[] = [];
  let order = start;
  const flush = () => {
    const body = cleanInline(para.join(' '));
    para = [];
    if (!body) return;
    for (const s of body.split(/(?<=[.!?])\s+(?=[A-Z`(])/)) {
      const t = s.trim();
      // Code that slipped outside a fence isn't a sentence.
      if (t.length >= 12 && /[a-z]{3}/i.test(t) && !CODEISH.test(t) && !codeOutsideTicks(t) && /\s/.test(t)) out.push({ kind: 'sentence', text: t, heading, source, order: order++ });
    }
  };
  for (const [at, raw] of all.entries()) {
    // Callouts ("> [!NOTE]") and quote markers are presentation, not words.
    const line = raw.replace(/\s+$/, '').replace(/^\s*>\s?/, '').replace(/^\[!(NOTE|TIP|WARNING|IMPORTANT|CAUTION)\]\s*/i, '');
    if (code) {
      if (/^\s*(```|~~~)/.test(line)) { out.push({ kind: 'code', text: code.join('\n'), heading, source, order: order++ }); code = null; }
      else code.push(line);
      continue;
    }
    if (/^\s*(```|~~~)/.test(line)) { flush(); code = []; continue; }
    const h = line.match(/^\s{0,3}#{1,6}\s+(.*)$/);
    if (h) { flush(); heading = cleanInline(h[1]!).replace(/^`|`$/g, ''); continue; }
    if (!line.trim()) { flush(); continue; }
    // Bullets and table rows read as their own sentences.
    if (/^\s*([-*+]|\d+[.)])\s+/.test(line)) { flush(); para.push(line.replace(/^\s*([-*+]|\d+[.)])\s+/, '')); flush(); continue; }
    if (/^\s*\|/.test(line)) { flush(); const row = tableRow(line, all[at + 1]); if (row) out.push({ kind: 'sentence', text: row, heading, source, order: order++ }); continue; }
    para.push(line.trim());
  }
  flush();
  if (code && (code as string[]).length) out.push({ kind: 'code', text: (code as string[]).join('\n'), heading, source, order: order++ });
  return out;
}

export type ExcerptAnswer =
  | { kind: "answer"; answer: string }
  | { kind: "unsupported" }
  | { kind: "excerpt" };

/**
 * An answer to a question about one selected passage, without a model.
 *
 * The excerpt is the whole source, so the answer is the sentences of it that
 * speak to the question, under the heading they belong to, quoted verbatim.
 * When the question names something the excerpt does not say, the honest reply
 * is "not in this excerpt", never the nearest sentence dressed up as an answer.
 * A selection with no prose at all (code only) has nothing to answer from, so
 * it comes back as the quote itself.
 */
/**
 * Words that ask about the passage itself rather than about a subject in it.
 * "What does this excerpt mean in plain language?" and "explain this" are
 * questions about the passage, and a passage can answer them by saying what it
 * says. A question with any other term is about something, and then the excerpt
 * either speaks to it or does not.
 */
const META_QUESTION_TERMS = new Set(
  [
    "explain", "explains", "explained", "explaining", "mean", "means", "meaning",
    "plain", "language", "simple", "simply", "clearly", "layman", "summary",
    "summarise", "summarize", "overview", "describe", "description", "gist",
    "understand", "excerpt", "passage", "selection", "text", "section", "quote",
    "say", "says", "saying", "talk", "talks", "about", "main", "point", "idea",
    "does", "do", "this", "that", "it", "here",
  ].map(stemToken),
);

function summariseExcerpt(units: Unit[]): string {
  // The sentence the excerpt opens with, then the sentences that carry the most
  // of its own distinctive words, in the order they are written.
  const df = new Map<string, number>();
  const own = units.map((u) => new Set(contentTokens(u.text)));
  for (const set of own) for (const t of set) df.set(t, (df.get(t) ?? 0) + 1);
  const weight = (i: number) => {
    let s = 0;
    for (const t of own[i]!) s += Math.log(1 + units.length / (1 + (df.get(t) ?? 0)));
    return s;
  };
  const picks = new Set<Unit>([units[0]!]);
  const ranked = units.map((u, i) => ({ u, w: weight(i) })).sort((a, b) => b.w - a.w);
  for (const { u } of ranked) {
    if (picks.size >= 3) break;
    picks.add(u);
  }
  const lines = ["What the excerpt says:", ""];
  for (const u of units.filter((x) => picks.has(x))) {
    const lead = u.heading && !u.text.includes(u.heading) ? `**${u.heading}**: ` : "";
    lines.push(`- ${lead}${u.text}`);
  }
  lines.push("", "_Quoted from the selected excerpt, not a generated answer._");
  return lines.join("\n");
}

export function answerExcerpt(question: string, text: string): ExcerptAnswer {
  const units = unitsOf(text, 1, 0).filter((u) => u.kind === "sentence");
  if (!units.length) return { kind: "excerpt" };
  const q = new Set(contentTokens(question));
  // A question about the passage itself ("explain this", the panel's default)
  // has no subject terms, so there is nothing for the excerpt to fail to
  // mention. It is answered by saying what the excerpt says.
  if (!q.size || [...q].every((t) => META_QUESTION_TERMS.has(t))) {
    return { kind: "answer", answer: summariseExcerpt(units) };
  }
  const df = new Map<string, number>();
  for (const u of units) for (const t of new Set(contentTokens(u.text))) df.set(t, (df.get(t) ?? 0) + 1);
  const idf = (t: string) => Math.log(1 + units.length / (1 + (df.get(t) ?? 0)));
  const scored = units.map((u) => {
    const own = new Set(contentTokens(u.text));
    const head = new Set(contentTokens(u.heading ?? ""));
    let s = 0;
    for (const t of q) if (own.has(t)) s += idf(t);
    else if (head.has(t)) s += 0.6 * idf(t);
    return { u, s };
  });
  const top = Math.max(...scored.map((x) => x.s));
  if (!(top > 0)) return { kind: "unsupported" };
  const picked = scored
    .filter((x) => x.s > 0 && x.s >= 0.4 * top)
    .sort((a, b) => a.u.order - b.u.order)
    .slice(0, 3);
  const lines = ["What the excerpt says about this:"];
  for (const { u } of picked) {
    const lead = u.heading && !u.text.includes(u.heading) ? `**${u.heading}**: ` : "";
    lines.push(`- ${lead}${u.text}`);
  }
  lines.push("", "_Quoted from the selected excerpt, not a generated answer._");
  return { kind: "answer", answer: lines.join("\n") };
}

export function extractiveAnswer(question: string, chunks: RetrievedChunk[], opts: { maxPoints?: number } = {}): string {
  const sources = chunks.slice(0, 3);
  if (!sources.length) return 'No passage in the source answers this.';
  const q = new Set(contentTokens(question));
  const units = sources.flatMap((c, i) => unitsOf(c.text, i + 1, i * 1000));
  // Body frequency is per sentence, but a heading belongs to its section.
  // Count it once rather than once per list item: adding relevant bullets
  // must not make their shared topic look like repeated background text.
  const df = new Map<string, number>();
  const tokens = units.map((u) => ({ own: new Set(contentTokens(u.text)), head: new Set(contentTokens(u.heading ?? '')) }));
  let previous: Unit | undefined;
  for (let i = 0; i < units.length; i++) {
    const u = units[i]!;
    const { own, head } = tokens[i]!;
    for (const t of own) df.set(t, (df.get(t) ?? 0) + 1);
    if (!previous || previous.source !== u.source || previous.heading !== u.heading) {
      for (const t of head) if (!own.has(t)) df.set(t, (df.get(t) ?? 0) + 1);
    }
    previous = u;
  }
  const idf = (t: string) => Math.log(1 + units.length / (1 + (df.get(t) ?? 0)));
  const score = (_u: Unit, i: number) => {
    const { own, head } = tokens[i]!;
    let s = 0;
    for (const t of q) if (own.has(t)) s += idf(t); else if (head.has(t)) s += 0.6 * idf(t);
    return s;
  };
  // A question that names an API with its own section ("Does onIdle wait…?")
  // gets that section's definition, its first sentence, even when it falls
  // under the 40% cut because other sentences share more of the question's
  // words. It still ranks by its score, so it fills a free slot and never
  // pushes out a stronger quote. Only headings
  // that read as identifiers (.onIdle(), pendingZero, max_tokens) count; a
  // plain-word heading like "queue" would match half the questions asked.
  // A plain-word heading counts too when the asker put that word in quotes or
  // backticks ("Event handler for 'error'"): they are naming it.
  const IDENTIFIER = /[.()_]|[a-z][A-Z]/;
  const LEAD_IN = /^(?:on|set|get|is|has|add|to|with|use)$/i;
  const quoted = new Set([...question.matchAll(/[`'"“‘]([\w.()]{2,40})[`'"”’]/g)].flatMap((m) => contentTokens(m[1]!)));
  /** The words a name is made of, without its parameters or verb: ".setPriority(id, priority)" is "priority". */
  const nameWords = (h: string) => {
    const parts = h.replace(/\(.*$/, '').replace(/([a-z])([A-Z])/g, '$1 $2').split(/[^A-Za-z0-9]+/).filter(Boolean);
    const core = parts.filter((w) => !LEAD_IN.test(w));
    return contentTokens((core.length ? core : parts).join(' '));
  };
  const named = new Set<Unit>();
  for (let i = 0; i < units.length; i++) {
    const u = units[i]!;
    const prev = units[i - 1];
    const first = u.kind === 'sentence' && (!prev || prev.source !== u.source || prev.heading !== u.heading);
    if (!first || !u.heading) continue;
    const head = [...tokens[i]!.head], words = nameWords(u.heading);
    if (IDENTIFIER.test(u.heading)
      ? (head.length && head.length <= 3 && head.every((t) => q.has(t))) || (words.length && words.every((t) => q.has(t)))
      : head.length === 1 && quoted.has(head[0]!)) named.add(u);
  }
  const raw = units.map((_, i) => score(units[i]!, i));
  const best = Math.max(0, ...raw.filter((_, i) => units[i]!.kind === 'sentence'));
  // What the asker quoted by name comes first; any other named section keeps its own score.
  const scored = units.map((u, i) => ({ u, s: named.has(u) && [...tokens[i]!.head].some((t) => quoted.has(t)) ? Math.max(raw[i]!, best) : raw[i]! }));
  const max = opts.maxPoints ?? 5;
  const top = Math.max(0, ...scored.filter((x) => x.u.kind === 'sentence').map((x) => x.s));
  const points = scored
    .filter((x) => x.u.kind === 'sentence' && x.s > 0 && (x.s >= 0.4 * top || named.has(x.u)))
    .sort((a, b) => b.s - a.s)
    .filter((x, i, all) => {
      // Near-duplicates (the same point said twice, as overlapping windows
      // repeat it) count once. Only within one section: two APIs defined in
      // the same words (".onIdle(): Returns a promise that settles when…" and
      // ".onPendingZero(): Returns a promise that settles when…") are two
      // different points.
      const words = new Set(contentTokens(x.u.text));
      return !all.slice(0, i).some((y) => { if (y.u.heading !== x.u.heading) return false; const o = contentTokens(y.u.text).filter((t) => words.has(t)).length; return o >= 0.7 * Math.min(words.size, new Set(contentTokens(y.u.text)).size); });
    })
    .slice(0, max);
  // A condition that follows a quoted point travels with it: "Except
  // payments." or "It must not restart with the cover open." changes what the
  // point means, so it's never cut away.
  const QUALIFIER = /^(except|unless|but|however|only|note|it must|must not|do not|don't|never|this does not|that does not)\b/i;
  for (const x of [...points]) {
    const next = units.find((u) => u.order === x.u.order + 1 && u.kind === 'sentence' && u.source === x.u.source);
    if (next && QUALIFIER.test(next.text) && !points.some((p) => p.u === next)) points.push({ u: next, s: x.s });
  }
  points.sort((a, b) => a.u.order - b.u.order);
  const example = scored.filter((x) => x.u.kind === 'code' && x.s > 0).sort((a, b) => b.s - a.s)[0]?.u;

  const lines: string[] = [];
  if (!points.length) {
    // Nothing matches word for word: show the opening of each source, briefly.
    lines.push('The closest passages, quoted:');
    for (const u of units.filter((x) => x.kind === 'sentence').slice(0, 3)) lines.push(`- ${u.heading ? `\`${u.heading}\`: ` : ''}${u.text} [Source ${u.source}]`);
  } else {
    lines.push('What the source says about this:');
    for (const { u } of points) {
      // An API name reads as code; a section name reads bold.
      const lead = u.heading && !u.text.includes(u.heading) ? (u.heading.startsWith('.') || /\(\)$/.test(u.heading) ? `\`${u.heading}\`: ` : `**${u.heading}**: `) : '';
      lines.push(`- ${lead}${u.text} [Source ${u.source}]`);
    }
  }
  if (example) {
    const code = example.text.split('\n').slice(0, 14).join('\n');
    lines.push('', `Example${example.heading ? ` from ${example.heading}` : ''} [Source ${example.source}]:`, '```', code, '```');
  }
  lines.push('', '_Quoted from the source, not a generated recommendation. Add a model in Settings for a written answer._');
  // The packed windows themselves follow, verbatim and cited, so nothing the
  // quote selection left out is lost (conditions, unknowns, retractions). The
  // app shows them folded under the quoted answer.
  const full = sources.map((c, i) => `${c.text}\n[Source ${i + 1}]`).join('\n\n');
  return `${lines.join('\n')}${PASSAGES_DIVIDER}${full}`;
}
