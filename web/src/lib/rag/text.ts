// Marks belong to a preceding letter/number. NFC cannot compose many Indic
// vowel signs, viramas or Arabic marks; dropping them changes word identity.
// Requiring a base character also keeps orphan marks out of the vocabulary.
/** The same letters and digits when there are no others, without looking up Unicode properties. */
const ASCII_TOKEN = /[a-z0-9]+/g;
const TOKEN_PATTERN = /[\p{L}\p{N}][\p{L}\p{N}\p{M}]*/gu;

export const QUERY_STOPWORDS = new Set([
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
  "did",
  "is",
  "it",
  "as",
  "be",
  "by",
  "if",
  "not",
  "can",
  "should",
  "would",
  "could",
  "when",
  "which",
  "who",
  "whom",
  "been",
  "have",
  "has",
  "had",
  "will",
  "just",
  "about",
  "than",
  "then",
  "also",
  "only",
  "over",
  "after",
  "before",
  "between",
  "same",
  "each",
  "other",
  "more",
  "most",
  "such",
  "very",
  "right",
  "me",
  "my",
  "we",
  "our",
  "i",
  "explain",
  "describe",
  "tell",
  "show",
  "work",
  "works",
  "please",
  "thanks",
]);

/** Shared ops vocabulary that must not let unrelated runbooks ride into context. */
// Every caller asks this set about stemmed tokens (contentTokens maps
// stemToken), so the list is stemmed once here. Written as plain words it
// missed every inflected form whose stem differs: "services" -> "servic",
// "failures" -> "failur", "handling" -> "handl" all escaped the damping.
export const GENERIC_OPS_TERMS: ReadonlySet<string> = new Set(
  [
    "node",
    "nodes",
    "memory",
    "cpu",
    "cpus",
    "ram",
    "resource",
    "resources",
    "server",
    "servers",
    "service",
    "services",
    "guide",
    "runbook",
    "error",
    "errors",
    "issue",
    "issues",
    "use",
    "using",
    "used",
    "handle",
    "handling",
    "system",
    "systems",
    "process",
    "limit",
    "limits",
    "timeout",
    "timeouts",
    "request",
    "requests",
    "cluster",
    "host",
    "free",
    "enough",
    "individual",
    "aggregate",
    "pattern",
    "failure",
    "failures",
  ].map(stemToken),
);

export function tokenize(text: string): string[] {
  // NFC first: decomposed input ("München" as u + combining diaeresis, the
  // NFD form PDF extractors and macOS emit) otherwise splits at the mark and
  // a composed-form query never matches it. Same word, same tokens.
  // Pure-ASCII text cannot change under NFC (every combining mark is
  // non-ASCII), so the common case skips the normalization scan.
  if (!/[\u0080-\uFFFF]/.test(text)) return text.toLowerCase().match(ASCII_TOKEN) ?? [];
  const runs = text.normalize("NFC").toLowerCase().match(TOKEN_PATTERN) ?? [];
  return UNSPACED.test(text) ? runs.flatMap(wordsInRun) : runs;
}

/** Scripts that don't put spaces between words, so one "token" would be the whole sentence. */
const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
let segmenter: Intl.Segmenter | null | undefined;
/** The words in such a run, by the dictionary every current browser and Node carry. Without one, its character pairs. */
function wordsInRun(run: string): string[] {
  if (!UNSPACED.test(run)) return [run];
  if (segmenter === undefined) segmenter = typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter("zh", { granularity: "word" }) : null;
  if (!segmenter) return pairs([...run]);
  const out: string[] = [];
  // Newer words ("插件", plugin) aren't in the dictionary and come back as single characters: take those in pairs.
  let loose: string[] = [];
  for (const { segment } of segmenter.segment(run)) {
    if ([...segment].length === 1) { loose.push(segment); continue; }
    out.push(...pairs(loose), segment); loose = [];
  }
  return [...out, ...pairs(loose)];
}
const pairs = (chars: string[]) => (chars.length < 3 ? (chars.length ? [chars.join("")] : []) : chars.slice(1).map((c, i) => chars[i]! + c));

/** Words that ask, in Chinese and Japanese: they say nothing about the subject. */
const ASKING = new Set("请问 如何 怎么 怎样 怎麼 什么 什麼 哪里 哪儿 哪个 哪些 为什么 是否 可以 能否 能够 需要 我们 你们 他们 这个 那个 这里 一个 没有 有没有 多少 多久 时候 です ます ください する して した され から まで こと もの これ それ どこ どう どの どれ いつ なに 何 どうやって どのように 方法 できます でき ますか です か".split(" "));

export function stemToken(token: string): string {
  // The operating system isn't more than one window ("rolling window", "context window").
  if (token.length < 5 || token === "windows") return token;
  if (token.endsWith("ing") && token.length > 6) return token.slice(0, -3);
  if (token.endsWith("ers") && token.length > 6) return token.slice(0, -1);
  if (token.endsWith("ies") && token.length > 5) return `${token.slice(0, -3)}y`;
  if (token.endsWith("es") && token.length > 5) return token.slice(0, -2);
  if (token.endsWith("ed") && token.length > 5) {
    const minusD = token.slice(0, -1);
    // cached → cache, expired → expire; stamped → stamp
    if (minusD.endsWith("e")) return minusD;
    return token.slice(0, -2);
  }
  if (token.endsWith("s") && !token.endsWith("ss") && token.length > 4) return token.slice(0, -1);
  return token;
}

/** The word a token counts as, or null when it says nothing about the text. */
export function contentToken(token: string): string | null {
  return token.length > 1 && !QUERY_STOPWORDS.has(token) && !ASKING.has(token) ? stemToken(token) : null;
}

export function contentTokens(text: string): string[] {
  const out: string[] = [];
  for (const token of tokenize(text)) { const word = contentToken(token); if (word !== null) out.push(word); }
  return out;
}

export function bigrams(tokens: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < tokens.length - 1; i += 1) {
    out.push(`${tokens[i]} ${tokens[i + 1]}`);
  }
  return out;
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  if (Math.abs(a.length - b.length) > 2) return 99;
  const prev = new Array<number>(b.length + 1);
  const cur = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j += 1) prev[j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    cur[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min((prev[j] ?? 99) + 1, (cur[j - 1] ?? 99) + 1, (prev[j - 1] ?? 99) + cost);
    }
    for (let j = 0; j <= b.length; j += 1) prev[j] = cur[j] ?? 99;
  }
  return prev[b.length] ?? 99;
}

/** Repair obvious typos against the corpus vocabulary (distance 1, or 2 for long tokens). */
export function expandTypos(queryTokens: string[], vocab: ReadonlySet<string>): string[] {
  const extra: string[] = [];
  for (const raw of queryTokens) {
    if (vocab.has(raw) || raw.length < 5) continue;
    let best: string | null = null;
    let bestD = 99;
    let ties = 0;
    const max = raw.length >= 8 ? 2 : 1;
    for (const v of vocab) {
      if (Math.abs(v.length - raw.length) > max) continue;
      const d = levenshtein(raw, v);
      if (d < bestD) {
        bestD = d;
        best = v;
        ties = 1;
      } else if (d === bestD) {
        ties += 1;
      }
    }
    if (best && bestD <= max && ties === 1) extra.push(best);
  }
  return extra;
}

export function tokenSetMatches(queryToken: string, doc: ReadonlySet<string>): boolean {
  if (doc.has(queryToken)) return true;
  const stemmed = stemToken(queryToken);
  if (doc.has(stemmed)) return true;
  if (queryToken.length < 4) return false;
  for (const t of doc) {
    if (t.length < 4) continue;
    if (t.startsWith(queryToken) || queryToken.startsWith(t)) return true;
  }
  return false;
}

export function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.trim().length / 4));
}

export async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function slugify(input: string): string {
  const slug = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  return slug || "document";
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length);
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < n; i += 1) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    dot += x * y;
    na += x * x;
    nb += y * y;
  }
  if (na === 0 || nb === 0) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

export function l2Normalize(values: number[]): number[] {
  let sum = 0;
  for (const v of values) sum += v * v;
  const mag = Math.sqrt(sum);
  if (mag === 0) return values;
  return values.map((v) => v / mag);
}

export function parseEmbedding(raw: string | null): number[] | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed) || parsed.length === 0) return null;
    for (const n of parsed) {
      if (typeof n !== "number" || !Number.isFinite(n)) return null;
    }
    return parsed as number[];
  } catch {
    return null;
  }
}

/**
 * Cut at `end` without splitting a surrogate pair. Half an emoji is a lone
 * surrogate: it renders as U+FFFD and serialises as an unpaired \ud83d escape,
 * so a snippet cut mid-pair shows garbage in the citation it is quoted into.
 */
export function cutAtCodePoint(text: string, end: number): string {
  if (end <= 0) return "";
  if (end >= text.length) return text;
  const last = text.charCodeAt(end - 1);
  return last >= 0xd800 && last <= 0xdbff ? text.slice(0, end - 1) : text.slice(0, end);
}

export function snippet(text: string, max = 280): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  return `${cutAtCodePoint(clean, max - 1)}…`;
}
