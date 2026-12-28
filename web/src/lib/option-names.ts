/**
 * People ask about "the retry delay" and the docs call it `retryDelay`. The
 * question is put in the docs' own spelling before it is looked up.
 */
const CAMEL = /\b[a-z][a-z0-9]*(?:[A-Z][a-z0-9]*)+\b|\b(?:[A-Z][a-z0-9]+){2,}\b/g;
const spaced = (name: string) => name.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/([A-Z])([A-Z][a-z])/g, "$1 $2").toLowerCase();

export type Names = { /** "retry delay" to "retryDelay" */ joined: Map<string, string>; text: string };

export function namesIn(source: string): Names {
  const joined = new Map<string, string>();
  for (const m of source.matchAll(CAMEL)) { const key = spaced(m[0]); if (key.includes(" ") && !joined.has(key)) joined.set(key, m[0]); }
  return { joined, text: source.toLowerCase() };
}

export function inTheirNames(question: string, names: Names): string {
  let out = question;
  const words = [...out.matchAll(/[A-Za-z][A-Za-z0-9]*/g)];
  // The longest name first, and only when the docs never write it as separate words.
  for (let size = Math.min(4, words.length); size > 1; size--) for (let i = words.length - size; i >= 0; i--) {
    const run = words.slice(i, i + size), from = run[0]!.index, last = run[size - 1]!, to = last.index + last[0].length;
    if (/[^\s_-]/.test(out.slice(from, to).replace(/[A-Za-z0-9]/g, ""))) continue;
    const key = run.map((w) => w[0].toLowerCase()).join(" "), name = names.joined.get(key);
    if (!name || names.text.includes(key)) continue;
    out = out.slice(0, from) + name + out.slice(to);
    return inTheirNames(out, names);
  }
  return out;
}

export type Definition = { path: string; line: number; text: string };
/** What is left of "what does the retry delay do?" once the name is taken out. */
const ASKING = /^(?:(?:so|and|hey|ok),?\s+)?(?:(?:what(?:'s|s)?|which|explain|describe|meaning|define|default)\b.*|)$/i;
const FILLER = /\b(?:what(?:'s|s)?|which|explain|describe|meaning|mean|means|define|default|value|do|does|did|is|are|the|a|an|of|for|this|that|option|options|flag|flags|setting|settings|parameter|param|argument|arg|field|property|prop|config|key|used|use|by|in|it|to|set|and|command[- ]line|cli)\b/gi;
const words = (t: string) => t.match(/\p{L}{3,}/gu)?.length ?? 0;

/**
 * "What does --dry-run do?" is settled by the line that defines it: a table
 * row, a heading or a list item that opens with that name. Search ranks pages
 * that merely mention it just as high. More than one line comes back when the
 * docs give the same name to different things.
 */
export function definitionsOf(docs: Array<{ path: string; text: string }>, question: string): Definition[] {
  const q = question.trim().replace(/[?.!\s]+$/, ""), name = /(?<![\w-])--?[A-Za-z][\w-]*(?![\w-])/.exec(q)?.[0] ?? /`?\b([a-z][a-z0-9]*(?:[A-Z][a-z0-9]*)+)\b`?/.exec(q)?.[1];
  if (!name || !ASKING.test(q.replace(name, "").trim()) && q !== name || /[\p{L}\p{N}]/u.test(q.replace(name, "").replace(FILLER, "").replace(/'s?\b/g, ""))) return [];
  const safe = name.replace(/[^\w]/g, "\\$&"), opens = new RegExp(`^(?:[-*+]\\s+|\\|\\s*|#{1,6}\\s+|\\d+\\.\\s+)?[\\s\`"*_]*(?:--?[\\w-]+(?:[ =][<\\[]?[\\w|.-]+[>\\]]?)?[\`"*_]*\\s*(?:,|/|\\||\\s)\\s*[\`"*_]*)?${safe}(?![\\w-])`);
  const found: Definition[] = [], said = new Set<string>();
  for (const d of docs) {
    if (!d.text.includes(name)) continue;
    const lines = d.text.split("\n");
    for (let i = 0; i < lines.length && found.length < 3; i++) {
      const l = lines[i]!, trimmed = l.trim();
      if (!trimmed.includes(name) || !opens.test(trimmed)) continue;
      const cells = trimmed.startsWith("|") ? trimmed.replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((c) => c.trim()).filter(Boolean) : null;
      let text = "", at = i;
      if (cells) { if (cells.length > 1 && words(cells.slice(1).join(" ")) > 1) text = `${cells[0]}: ${cells.slice(1).join("; ")}`; }
      else if (/^#/.test(trimmed)) {
        // Under a heading, the first line that says something.
        for (let n = i + 1; n < Math.min(lines.length, i + 14) && !/^#{1,6} /.test(lines[n]!); n++) {
          if (/^\s*(?:```|~~~)/.test(lines[n]!)) { n++; while (n < lines.length && !/^\s*(?:```|~~~)/.test(lines[n]!)) n++; continue; }
          if (words(lines[n]!) > 2 && !/^\s*(?:[-*]\s+)?\**(?:type|default|cli|related)\b/i.test(lines[n]!)) { text = lines[n]!.trim().replace(/^[-*>]\s+/, ""); at = n; break; }
        }
      } else if (/^[-*+]\s|^\s*-{1,2}[A-Za-z]/.test(trimmed)) {
        const item = trimmed.replace(/^[-*+]\s+(?!-)/, "");
        // A command that only starts with the name isn't describing it.
        if (words(item.slice(item.indexOf(name) + name.length)) > 1) text = item.replace(/\s{2,}/g, ": ");
        else if (/^\s+\S/.test(lines[i + 1] ?? "") && words(lines[i + 1]!) > 1) text = `${item}: ${lines[i + 1]!.trim()}`;
      }
      const key = text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
      if (!text || said.has(key)) continue;
      said.add(key); found.push({ path: d.path, line: at + 1, text: text.length > 260 ? `${text.slice(0, 257).replace(/\s+\S*$/, "")}…` : text });
    }
    if (found.length >= 3) break;
  }
  return found;
}
