import type { RetrievedChunk } from './types';
import { contentTokens } from './text';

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
      if (t.length >= 12 && /[a-z]{3}/i.test(t) && !CODEISH.test(t) && /\s/.test(t)) out.push({ kind: 'sentence', text: t, heading, source, order: order++ });
    }
  };
  for (const raw of all) {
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
    if (/^\s*\|/.test(line)) continue;
    para.push(line.trim());
  }
  flush();
  if (code && (code as string[]).length) out.push({ kind: 'code', text: (code as string[]).join('\n'), heading, source, order: order++ });
  return out;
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
  const IDENTIFIER = /[.()_]|[a-z][A-Z]/;
  const named = new Set<Unit>();
  for (let i = 0; i < units.length; i++) {
    const u = units[i]!;
    const prev = units[i - 1];
    const first = u.kind === 'sentence' && (!prev || prev.source !== u.source || prev.heading !== u.heading);
    if (!first || !u.heading || !IDENTIFIER.test(u.heading)) continue;
    const head = [...tokens[i]!.head];
    if (head.length && head.length <= 3 && head.every((t) => q.has(t))) named.add(u);
  }
  const scored = units.map((u, i) => ({ u, s: score(u, i) }));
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
