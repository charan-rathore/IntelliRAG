/**
 * Checks what an answer says about a repository against the repository. No
 * model: a file is there or it isn't, a function is named somewhere or nowhere.
 *
 * The same rules as the command-line tool (crates/proofread), held to the same
 * cases (crates/proofread/spec.json). It reads the answer first, so the
 * repository can stream past once and none of it has to be kept.
 */
export type Place = { path: string; line?: number };
export type Verdict =
  | { verdict: "found"; place: Place }
  | { verdict: "elsewhere"; place: Place; said: string }
  /** Nowhere in this repository. Not "wrong": it may belong to a library. */
  | { verdict: "missing"; closest?: string }
  | { verdict: "unsure"; why: string };
type Rule = "quote" | "script" | "path" | "flag" | "name";
export type Mark = { rule: Rule; text: string; at: [from: number, to: number] } & Verdict;
type Claim = { rule: Rule; text: string; at: [number, number]; words: string[] };
type Piece = { text: string; context: "code" | "shell" | "link" | "quote"; at: [number, number]; before: string };

/* ---------------------------------------------------------------- reading -- */

/** The pieces of an answer worth reading. A word is a claim about code only when the writer set it as code. */
export function pieces(answer: string): Piece[] {
  const out: Piece[] = [], lines = answer.split("\n");
  let at = 0, said = "", fence: { mark: string; shell: boolean } | null = null, quote: { from: number; to: number; text: string; before: string } | null = null;
  const endQuote = () => { if (quote) out.push({ text: quote.text.trim(), context: "quote", at: [quote.from, quote.to], before: quote.before }); quote = null; };
  for (const line of lines) {
    const start = at; at += line.length + 1;
    const mark = /^\s*(?:[-*+]\s+|\d+[.)]\s+)?(`{3,}|~{3,})\s*([\w-]*)/.exec(line);
    if (fence) {
      if (mark && line.trim().startsWith(fence.mark) && !mark[2]) { fence = null; continue; }
      const command = line.trim().replace(/^\$ /, "");
      if (fence.shell && command && !command.startsWith("#")) { const from = start + line.indexOf(command); out.push({ text: command, context: "shell", at: [from, from + command.length], before: "" }); }
      continue;
    }
    if (mark) { endQuote(); fence = { mark: mark[1]!, shell: /^(?:sh|bash|shell|console|zsh|shell-session)$/i.test(mark[2]!) }; said = ""; continue; }
    const quoted = /^\s{0,3}>\s?/.exec(line);
    if (quoted) {
      if (!quote) { quote = { from: start, to: 0, text: "", before: said }; said = ""; }
      quote.text += `${line.slice(quoted[0].length)} `; quote.to = start + line.length;
    } else if (quote) endQuote();
    if (!line.trim()) { if (!quote && !/[:.]\s*$/.test(said)) said = ""; continue; }
    if (/^\s*(?:[-*+]|\d+[.)]|#{1,6})\s/.test(line)) said = "";
    for (const m of line.matchAll(/(`+)(.+?)\1(?!`)|\]\(([^)\s]+)\)|\|/g)) {
      const from = start + m.index, before = said + line.slice(0, m.index);
      if (m[2] !== undefined) {
        const inner = m[2].trim(), i = from + m[0].indexOf(inner);
        if (inner) out.push({ text: inner, context: "code", at: [i, i + inner.length], before: before.slice(Math.max(before.lastIndexOf(". ") + 1, before.lastIndexOf("|") + 1)) });
      } else if (m[3] !== undefined && !/^[#/]|:/.test(m[3])) { const open = line.lastIndexOf("[", m.index); if (open >= 0) out.push({ text: m[3], context: "link", at: [start + open, from + m[0].length], before: "" }); }
    }
    said = `${said}${line} `.split(". ").at(-1)!;
  }
  endQuote();
  return out.sort((a, b) => a.at[0] - b.at[0]);
}

/** The sentence proposes something rather than describing what's there. */
const proposes = (p: Piece) => /(?<![\p{L}\p{N}])(?:create|creating|add|adding|new|rename|call it|name it|named|for example|e\.g|such as|like|say|imagine|suppose|your|generate|generates|write|save|would)(?![\p{L}\p{N}])/iu.test(p.before.slice(-70));

const EXTENSION = /.\.(?:tsx?|jsx?|[mc][jt]s|py[ix]?|rs|go|java|kt|swift|rb|php|[ch]|cc|[ch]pp|cs|exs?|scala|clj|lua|sh|ps1|sql|s?css|html|vue|svelte|mdx?|rst|txt|json|ya?ml|toml|ini|cfg|ipynb|proto|graphql|mk|tf)$/;
const BUILT = /(?:^|\/)(?:dist|build|node_modules|target|out|coverage|htmlcov|\.?venv|__pycache__|\.git)(?:\/|$)/;
const YOURS = new Set(["pyproject.toml", "setup.py", "setup.cfg", "requirements.txt", "conftest.py", "package.json", "tsconfig.json", "Dockerfile", "docker-compose.yml", "main.py", "app.py", "index.html", "Cargo.toml", "go.mod", ".gitignore"]);
const PRODUCTS = new Set(["GitHub", "JavaScript", "TypeScript", "PyPI", "PostgreSQL", "MySQL", "OpenAI", "GraphQL", "WebSocket"]);
/** `foo.ts` stands for a file of yours. `footer.ts` and `dummy_spec.rb` don't. */
const isPlaceholder = (path: string) => /path\/to|xxx|(?<![a-z])(?:your|example|my[-_]|foo(?![a-z])|bar\.)/i.test(path);
const nameOf = (path: string) => path.slice(path.lastIndexOf("/") + 1);

/** The path without its line number, and the last line it points at. */
function splitPath(text: string): [path: string, line?: number] {
  const m = /^(.*?)(?:#L(\d+)(?:-L?(\d+))?|:(\d+)(?:-(\d+))?(?::\d+)?)$/.exec(text);
  return m ? [m[1]!, Number(m[3] ?? m[2] ?? m[5] ?? m[4])] : [text.split("#")[0]!];
}
function readPath(p: Piece): Claim | null {
  if (p.context !== "code" && p.context !== "link") return null;
  const [path] = splitPath(p.text);
  if (!path || /^[/~@\-%\\]|^\.\.\/|\/\/|[\s*{}<>$()=,;'"|?[\]!…]/.test(path)) return null;
  const extension = EXTENSION.test(nameOf(path)), folder = path.endsWith("/") && path.length > 2;
  // Whether a/b is a folder here or somebody's branch is known only once the files are; judged then.
  return extension || folder || path.includes("/") || p.context === "link" ? { rule: "path", text: p.text, at: p.at, words: [nameOf(path)] } : null;
}

const BUILT_IN = new Set("install i ci add remove rm create init dlx exec publish link update up upgrade outdated audit why list ls login pack view info config cache store import patch workspace workspaces global set x".split(" "));
const TAKES_VALUE = new Set(["--filter", "-F", "-C", "--dir", "--prefix", "--cwd", "-w", "--workspace", "-f"]);
/** `npm run build`, `make test` → the file that would define it, and its name. */
function task(text: string): { file: "package.json" | "Makefile" | "justfile"; name: string; bare: boolean } | null {
  const all = text.split(/\s+/).filter((_, i, w) => !TAKES_VALUE.has(w[i - 1] ?? "")), runner = all[0], words = all.slice(1).filter((w) => !w.startsWith("-"));
  let name = words[0], bare = false;
  if (!name) return null;
  if (runner === "make" || runner === "just") return /^[\w\-:./]+$/.test(name) ? { file: runner === "make" ? "Makefile" : "justfile", name, bare } : null;
  if (runner !== "npm" && runner !== "pnpm" && runner !== "yarn" && runner !== "bun") return null;
  if (name === "run" || name === "run-script") name = words[1];
  else { if (BUILT_IN.has(name) || runner === "bun" || (runner === "npm" && name !== "test" && name !== "start")) return null; bare = runner !== "npm"; }
  return name && /^[\w\-:./]+$/.test(name) ? { file: "package.json", name, bare } : null;
}
function readFlag(p: Piece): Claim | null {
  const m = p.context === "code" ? /^(--([a-z][a-z0-9-]{2,}))(?:[=\s]|$)/i.exec(p.text) : null;
  if (!m) return null;
  // Parsers often declare it without the dashes: as a string, or as a field.
  // The word alone proves nothing: "force" is in half the comments ever written.
  const flag = m[1]!, bare = m[2]!;
  return { rule: "flag", text: p.text, at: p.at, words: [flag, `"${bare}"`, `'${bare}'`, `${bare}:`, ...(bare.includes("-") ? [bare.replaceAll("-", "_"), bare.replace(/-(\w)/g, (_, c: string) => c.toUpperCase())] : [])] };
}
function readName(p: Piece): Claim | null {
  if (p.context !== "code") return null;
  const m = /^[@&*]*([^(<!?]+)(?:<[^(]*)?(\(.*\))?[!?]*$/s.exec(p.text);
  if (!m) return null;
  const parts = m[1]!.replace(/^\./, "").split(/::|[.#]/), last = parts.at(-1)!;
  if (parts.length > 5 || !parts.every((x) => /^[\p{L}_$][\p{L}\p{N}_$]+$/u.test(x)) || last.length < 3 || PRODUCTS.has(last)) return null;
  // Shaped like code: max_files, maxFiles. "timeout" alone is a word.
  const inner = last.replace(/^_+|_+$/g, "");
  return m[2] || parts.length > 1 || inner.includes("_") || /[a-z][A-Z]/.test(inner) ? { rule: "name", text: p.text, at: p.at, words: parts } : null;
}
/** Plenty of quoted paragraphs are asides. These words say it's somebody's. */
function readQuote(p: Piece): Claim | null {
  return p.context === "quote" && /\b(?:docs|documentation|readme|guide|says?|states|quot(?:e|ing)|according|contributing)\b/i.test(p.before) && p.text.split(/\s+/).length >= 6 && !/^\[!|…|\.\.\./.test(p.text) ? { rule: "quote", text: p.text, at: p.at, words: [] } : null;
}

/* ---------------------------------------------------------------- looking -- */

type Hit = { place: Place; rank: number; historyOnly: boolean };
const PROSE = /\.(?:mdx?|rst|txt)$/, HISTORY = /changelog|history\.|changes\.|release-notes|releases\/|whatsnew|\/news|migration/i, TEST = /test|spec|fixture|example/i;
const SAYS_NOTHING = /\.lock$|\.min\.|\.map$|(?:^|\/)(?:package-lock\.json|pnpm-lock\.yaml|go\.sum)$/;
const DECLARES = /(?:^|\s)(?:def|class|fn|func|function|const|let|var|type|interface|struct|enum|trait|impl|mod|module|macro_rules!|static|export|object|record|define)\s+$/;
const isWord = (c: string | undefined) => c !== undefined && /[\w\u0080-\uffff]/.test(c);
const bones = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
const lineAt = (text: string, i: number) => { let n = 1; for (let k = text.indexOf("\n"); k >= 0 && k < i; k = text.indexOf("\n", k + 1)) n++; return n; };
function hasWord(text: string, word: string) { for (let i = text.indexOf(word); i >= 0; i = text.indexOf(word, i + 1)) if (!isWord(text[i - 1]) && !isWord(text[i + word.length])) return true; return false; }

/** Reads an answer, then is shown the repository one file at a time, then judges. */
export class Proofreader {
  private readonly claims: Array<Claim & { piece: Piece }> = [];
  private readonly paths = new Set<string>();
  private readonly folders = new Set<string>();
  private readonly byName = new Map<string, string[]>();
  private readonly hits = new Map<string, Hit>();
  private readonly manifests = new Map<string, string>();
  private readonly cited = new Map<string, { lines: number; has: Set<string> }>();
  private readonly quoted = new Map<Claim, Place>();
  private readonly near = new Map<string, { d: number; word: string }>();
  private readonly words: string[];
  private readonly find: RegExp | null;
  private readonly names: Array<{ word: string; key: string; far: number }>;
  private readonly tails: string[];
  constructor(answer: string) {
    for (const p of pieces(answer)) {
      const c = readQuote(p) ?? (p.context === "quote" ? null : (p.context !== "link" && task(p.text) ? { rule: "script" as const, text: p.text, at: p.at, words: [] } : readPath(p) ?? readFlag(p) ?? readName(p)));
      if (c) this.claims.push({ ...c, piece: p });
    }
    // "docs/" has no file name, and looking for nothing never ends.
    this.words = [...new Set(this.claims.flatMap((c) => c.words))].filter(Boolean).sort((a, b) => b.length - a.length);
    // A lookahead finds every word at a position, so `sleep` isn't hidden by `sleepUntil`.
    this.find = this.words.length ? new RegExp(this.words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "g") : null;
    this.names = [...new Set(this.claims.filter((c) => c.rule === "name").map((c) => c.words.at(-1)!))].map((word) => ({ word, key: keyOf(word), far: slip(word) })).filter((n) => n.far);
    this.tails = this.claims.filter((c) => c.rule === "path").map((c) => splitPath(c.text)[0].replace(/^\.\//, "").replace(/\/$/, ""));
  }
  get empty() { return !this.claims.length; }
  /** How many things the answer names. Each is looked for in every file. */
  get size() { return this.claims.length; }
  /** A guess at the file that was meant compares every path, so only the first misses get one. */
  private guesses = 30;

  /** Every path has to pass through here, whether or not its text is wanted. */
  wants(path: string, size: number): boolean {
    this.paths.add(path);
    const name = nameOf(path), same = this.byName.get(name);
    if (same) same.push(path); else this.byName.set(name, [path]);
    for (let i = path.indexOf("/"); i >= 0; i = path.indexOf("/", i + 1)) this.folders.add(path.slice(0, i));
    return size <= 4 << 20 && !SAYS_NOTHING.test(path);
  }

  look(path: string, text: string) {
    if (text.slice(0, 4096).includes("\0")) return;
    const name = nameOf(path);
    if (name === "package.json" || name === "Makefile" || name === "justfile") this.manifests.set(path, text);
    const old = HISTORY.test(path), prose = PROSE.test(path), kind = old ? 4 : prose ? 3 : TEST.test(path) ? 2 : 1;
    if (this.tails.some((t) => path === t || path.endsWith(`/${t}`))) this.cited.set(path, { lines: text.split("\n").length - (text.endsWith("\n") ? 1 : 0), has: new Set(this.words.filter((w) => hasWord(text, w))) });
    if (prose) for (const c of this.claims) if (c.rule === "quote") {
      const have = this.quoted.get(c);
      if (have && have.path < path) continue;
      const want = bones(c.text); const ends: number[] = []; let all = "";
      for (const l of text.split("\n")) { all += bones(l); ends.push(all.length); }
      const i = all.indexOf(want);
      if (i >= 0) this.quoted.set(c, { path, line: ends.findIndex((e) => e > i) + 1 });
    }
    if (this.find) for (const word of this.words) this.lookFor(word, path, text, kind, old);
    if (this.names.length && !prose) for (const m of text.matchAll(/[\w\u0080-\uffff]{4,}/g)) this.lookNear(m[0]);
  }
  private lookFor(word: string, path: string, text: string, kind: number, old: boolean) {
    // `--dry` is not in `--dry-run` or `---dry`; `max` is not in `maxTasks`.
    const dashed = word.includes("-"), runsOn = (c: string | undefined, own: string) => (isWord(c) && (isWord(own) || own === "-")) || (dashed && c === "-");
    for (let i = text.indexOf(word); i >= 0; i = text.indexOf(word, i + 1)) {
      if (runsOn(text[i - 1], word[0]!) || runsOn(text[i + word.length], word.at(-1)!)) continue;
      const head = text.lastIndexOf("\n", i - 1) + 1, lead = text.slice(head, i);
      const defined = kind < 3 && (DECLARES.test(lead) || (/^\s*func \(/.test(lead) && lead.endsWith(") ")));
      const rank = defined ? kind - 1 : kind + 1, have = this.hits.get(word);
      if (!have || rank < have.rank || (rank === have.rank && path < have.place.path)) this.hits.set(word, { place: { path, line: lineAt(text, i) }, rank, historyOnly: old && (have?.historyOnly ?? true) });
      else if (!old) have.historyOnly = false;
      if (defined || kind > 2) return; // nothing later in this file can be a better place
    }
  }
  private readonly met = new Set<string>();
  private lookNear(word: string) {
    if (this.met.has(word)) return;
    if (this.met.size < 400_000) this.met.add(word);
    for (const n of this.names) {
      if (Math.abs(n.word.length - word.length) > n.far || word === n.word) continue;
      const d = n.key.includes(" ") && keyOf(word) === n.key ? 1 : distance(word, n.word), best = this.near.get(n.word);
      if (d <= n.far && (!best || d < best.d || (d === best.d && word < best.word))) this.near.set(n.word, { d, word });
    }
  }

  /** One mark per claim, in the order they were written. */
  marks(answer: string): Mark[] {
    const out: Array<Mark & { words: string[] }> = [];
    for (const c of this.claims) { const v = this.judge(c); if (v) out.push({ rule: c.rule, text: c.text, at: c.at, words: c.words, ...v } as Mark & { words: string[] }); }
    // "`solve()` in `resolver.rs`" also says that one holds the other.
    for (let i = 1; i < out.length; i++) {
      const n = out[i - 1]!, f = out[i]!;
      if (n.rule !== "name" || f.rule !== "path" || n.verdict !== "found" || f.verdict !== "found" || n.place.path === f.place.path || n.at[1] > f.at[0]) continue;
      if (!/^[`(\s]*(?:in|from|is in|are in|lives in|defined in|is defined in|implemented in|found in)[`(\s]*$/i.test(answer.slice(n.at[1], f.at[0]))) continue;
      const file = this.cited.get(f.place.path);
      if (file && !file.has.has(n.words.at(-1)!)) out[i - 1] = { rule: n.rule, text: n.text, at: n.at, words: n.words, verdict: "elsewhere", place: n.place, said: f.place.path };
    }
    return out.map(({ words: _words, ...m }) => m);
  }
  private judge(c: Claim & { piece: Piece }): Verdict | null {
    if (c.rule === "quote") { const place = this.quoted.get(c); return place ? { verdict: "found", place } : { verdict: "missing" }; }
    if (c.rule === "script") return this.judgeScript(c);
    if (c.rule === "path") return this.judgePath(c);
    const word = c.rule === "flag" ? c.words.find((w) => this.hits.has(w)) : c.words.at(-1)!, hit = word ? this.hits.get(word) : undefined;
    if (hit?.historyOnly) return { verdict: "unsure", why: "Only in the changelog now. Removed?" };
    if (hit) return { verdict: "found", place: hit.place };
    const owner = c.words[0]!;
    if (c.rule === "name" && c.words.length > 1 && this.hits.has(owner)) return { verdict: "unsure", why: `${word} isn't here. Maybe a library's?` };
    const near = c.rule === "name" ? this.near.get(word!)?.word : undefined;
    return { verdict: "missing", ...(near ? { closest: near } : {}) };
  }
  private judgePath(c: Claim & { piece: Piece }): Verdict | null {
    const [written, line] = splitPath(c.text), path = written.replace(/^\.\//, "").replace(/\/$/, ""), name = nameOf(path), tail = `/${path}`;
    const known = this.folders.has(path.split("/")[0]!) && path.includes("/"), extension = EXTENSION.test(name), slashed = written.endsWith("/") && written.length > 2;
    const same = this.paths.has(path) ? [path] : this.folders.has(path) ? [] : (this.byName.get(name) ?? []).filter((f) => f.endsWith(tail));
    if (same.length === 1) {
      const has = this.cited.get(same[0]!)?.lines;
      if (line && has !== undefined && line > has) return { verdict: "missing", closest: `${same[0]} ends at line ${has}` };
      return { verdict: "found", place: { path: same[0]!, ...(line ? { line } : {}) } };
    }
    if (same.length) return { verdict: "unsure", why: `Which one? ${same.length} files have this name.` };
    const folder = this.folders.has(path) ? path : [...this.folders].filter((f) => f.endsWith(tail)).sort()[0];
    if (folder && (extension || slashed || known || c.piece.context === "link" || this.folders.has(path))) return { verdict: "found", place: { path: `${folder}/` } };
    const brand = !path.includes("/") && /^[A-Z].*\.js$/.test(name), example = isPlaceholder(this.folders.has(path.slice(0, -name.length - 1)) ? name : path);
    if (example || brand || name.startsWith(".env") || BUILT.test(path) || (name === path && YOURS.has(name)) || proposes(c.piece)) return null;
    if (!extension && !known && !(slashed && c.piece.context === "code" && known) && c.piece.context === "code") return null;
    const named = path.includes("/") ? undefined : this.hits.get(path);
    if (named) return { verdict: "unsure", why: `No such file, but ${named.place.path}:${named.place.line} names it.` };
    const closest = this.closestPath(path);
    return { verdict: "missing", ...(closest ? { closest } : {}) };
  }
  private closestPath(path: string): string | undefined {
    if (this.guesses-- <= 0) return undefined;
    const name = nameOf(path), stem = (n: string) => n.replace(/(?<=.)\..*/, "").toLowerCase(), here = this.byName.get(name);
    if (here) return here[0];
    const best = (all: string[]) => all.map((f) => [distance(f, path), f] as const).sort((a, b) => a[0] - b[0] || a[1].length - b[1].length)[0]?.[1], all = [...this.paths];
    return (stem(name).length > 3 ? best(all.filter((f) => stem(nameOf(f)) === stem(name))) : undefined) ?? best(all.filter((f) => Math.abs(nameOf(f).length - name.length) <= slip(name) && distance(nameOf(f), name) <= slip(name)));
  }
  private judgeScript(c: Claim): Verdict | null {
    const t = task(c.text)!, all: string[] = [];
    if (!this.byName.has(t.file)) return null; // about the reader's own project
    let found: Place | undefined;
    for (const [path, text] of [...this.manifests].filter(([p]) => nameOf(p) === t.file && !p.includes("node_modules/")).sort(([a], [b]) => a.split("/").length - b.split("/").length || (a < b ? -1 : 1))) {
      for (const [name, line] of t.file === "package.json" ? scripts(text) : targets(text)) { if (name === t.name) found ??= { path, ...(line ? { line } : {}) }; all.push(name); }
    }
    if (found) return { verdict: "found", place: found };
    if (t.bare) return { verdict: "unsure", why: "Not a script. Maybe a program it installs?" };
    const near = all.filter((n) => distance(n, t.name) <= Math.max(1, slip(t.name)) || n.split(/[:-]/).includes(t.name)).sort((a, b) => distance(a, t.name) - distance(b, t.name))[0];
    return { verdict: "missing", ...(near ? { closest: near } : {}) };
  }
}

function scripts(text: string): Array<[string, number]> {
  try { const lines = text.split("\n"); return Object.keys((JSON.parse(text) as { scripts?: object }).scripts ?? {}).map((n) => [n, lines.findIndex((l) => l.trimStart().startsWith(`"${n}"`)) + 1]); } catch { return []; }
}
function targets(text: string): Array<[string, number]> {
  return text.split("\n").flatMap((l, i): Array<[string, number]> => { const m = /^([^\s#.:][^:="$]*):(?!=)/.exec(l); return m ? m[1]!.trim().split(/\s+/).map((n) => [n.replace(/^@/, ""), i + 1]) : []; });
}

/** How many letters off still counts as the same word misspelt. */
const slip = (w: string) => (w.length < 5 ? 0 : w.length < 9 ? 1 : w.length < 16 ? 2 : 3);
/** The words of a name in a settled order, so `tasksMaxSet` meets `setMaxTasks`. */
const keyOf = (name: string) => name.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase().split(/[\s_-]+/).filter(Boolean).sort().join(" ");
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 0; i < a.length; i++) { const next = [i + 1]; for (let j = 0; j < b.length; j++) next.push(Math.min(row[j]! + (a[i] === b[j] ? 0 : 1), next[j]! + 1, row[j + 1]! + 1)); row = next; }
  return row[b.length]!;
}
