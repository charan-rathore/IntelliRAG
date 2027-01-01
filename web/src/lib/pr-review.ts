/**
 * What a pull request looks like from inside the repository it wants to join.
 *
 * A diff shows what changed. It can't show what should have changed with it:
 * the places that still call a function it took away, or the helper it wrote
 * that the project already had. Those are the marks of a change made without
 * reading the repo, whoever or whatever made it. Nothing here guesses at that.
 */
export type PullFile = { filename: string; status: string; previous_filename?: string; patch?: string | null; additions: number; deletions: number };
type Family = "py" | "js" | "go" | "rs";
export type Def = { name: string; family: Family; top: boolean; path: string; params: string[] | null };
export type Asked = { name: string; family: Family; how: "gone" | "changed" | "added"; path: string; takes?: string[]; was?: string; now?: string };
export type Place = { path: string; line: number; text: string };
export type Left = Asked & { places: Place[]; count: number; files: number };
export type Twin = Asked & { place: Place };
export type Neighbours = { commit: string | null; files: number; left: Left[]; twins: Twin[]; map: Array<0 | 1 | 2> };

const FAMILY: Record<string, Family> = { py: "py", pyi: "py", js: "js", jsx: "js", mjs: "js", cjs: "js", ts: "js", tsx: "js", mts: "js", cts: "js", go: "go", rs: "rs" };
export const familyOf = (path: string): Family | null => (/\.d\.ts$|\.min\.js$/.test(path) ? null : FAMILY[path.split(".").at(-1)!] ?? null);
const HEAD: Record<Family, RegExp> = {
  py: /^(\s*)(?:async\s+)?def\s+(\w+)\s*(?:\[[^\]]*\])?\s*\(/,
  js: /^(\s*)(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:function\s*\*?\s+([\w$]+)\s*(?:<[^(]*>)?\s*\(|(?:const|let)\s+([\w$]+)\s*=\s*(?:async\s*)?(?:<[^(]*>\s*)?\((?=.*=>|[^)]*$))/,
  go: /^func\s+(\([^)]*\)\s*)?(\w+)\s*(?:\[[^\]]*\])?\s*\(/,
  rs: /^(\s*)(?:pub(?:\([^)]*\))?\s+)?(?:(?:async|unsafe|const|extern "C")\s+)*fn\s+(\w+)\s*(?:<[^(]*>)?\s*\(/,
};
const TEST = /(?:^|\/)(?:tests?|testing|__tests__|spec|e2e|fixtures?|testdata)\/|(?:^|\/)(?:test_|conftest)|[._-](?:test|spec)\.|_test\.\w+$/i;
const ASIDE = /(?:^|\/)(?:examples?|samples?|vendor|third_party|node_modules|dist|build|benchmarks?|scripts|docs?|_vendor|gen|generated)\/|zz_generated|_pb2|\.pb\./i;
export const isAside = (path: string) => ASIDE.test(path);
export const isTest = (path: string) => TEST.test(path);
/** `parse_args` and `readFile` are names. `close` and `update` belong to everybody. */
const shaped = (n: string) => n.length > 5 && !/^__/.test(n) && (/[a-z\d]_[a-z\d]/i.test(n) || /[a-z][A-Z]/.test(n));

/** The text between a call's brackets, cut at its own commas. Null when the diff doesn't show it all. */
export function params(text: string): string[] | null {
  const out: string[] = []; let depth = 0, from = 0, quote = "";
  // A comment can hold commas and brackets of its own.
  text = text.replace(/(^|\s)(?:# |\/\/ ).*$/gm, "$1");
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quote) { if (c === quote && text[i - 1] !== "\\") quote = ""; continue; }
    if (c === '"' || c === "'" || c === "`") { if (!(c === "'" && /[&<\s]/.test(text[i - 1] ?? "") && /^'\w+\b(?!')/.test(text.slice(i)))) quote = c; continue; }
    if ("([{".includes(c)) depth++;
    else if (")]}".includes(c)) { if (!depth) { out.push(text.slice(from, i)); return out.map((p) => p.trim()).filter(Boolean); } depth--; }
    else if (c === "," && !depth) { out.push(text.slice(from, i)); from = i + 1; }
  }
  return null;
}

type Line = { text: string; mark: " " | "+" | "-" };
function definitions(lines: Line[], family: Family, path: string): Array<Def & { touched: boolean }> {
  const out: Array<Def & { touched: boolean }> = [];
  lines.forEach((l, i) => {
    const m = HEAD[family].exec(l.text); if (!m) return;
    const rest = [l.text.slice(m[0].length), ...lines.slice(i + 1, i + 40).map((x) => x.text)].join("\n");
    out.push({ name: (m[2] ?? m[3])!, family, top: !m[1], path, params: params(rest), touched: l.mark !== " " });
  });
  return out;
}

/** Self and the rest: what somebody calling it has to hand over. */
function needs(list: string[], family: Family) {
  const given = list.filter((p) => !(family === "py" && /^(?:self|cls|\*|\/)$/.test(p)) && !(family === "rs" && /^&?(?:'\w+\s+)?(?:mut\s+)?self\b/.test(p)));
  const loose = family === "py" ? /^\*|=/ : family === "js" ? /^\.\.\.|=|^\w+\?/ : family === "go" ? /\.\.\./ : /$^/;
  // The type of a JS parameter can hold a `=>`, which is not a default.
  const optional = (p: string) => loose.test(family === "js" ? p.replace(/=>/g, "") : p);
  return { all: given.length, must: given.filter((p) => !optional(p)).length, open: given.some((p) => /^\*|\.\.\./.test(p)) };
}
/** Would a call that worked before still fit? */
export function breaks(was: string[], now: string[], family: Family): boolean {
  const a = needs(was, family), b = needs(now, family);
  return b.must > a.must || (!b.open && b.all < a.must);
}

/** The names worth looking up in the rest of the repo, from the patches alone. */
export function asked(files: PullFile[]): Asked[] {
  const before = new Map<string, Def>(), after = new Map<string, Def>(), key = (d: Def) => `${d.family}:${d.name}`, twice = new Set<string>();
  for (const f of files) {
    const family = familyOf(f.filename);
    if (!family || !f.patch || TEST.test(f.filename) || ASIDE.test(f.filename)) continue;
    for (const hunk of f.patch.split(/^@@.*$/m).slice(1)) {
      const lines: Line[] = hunk.split("\n").slice(1).filter((l) => !l.startsWith("\\")).map((l) => ({ mark: (l[0] === "+" || l[0] === "-" ? l[0] : " ") as Line["mark"], text: l.slice(1) }));
      for (const d of definitions(lines.filter((l) => l.mark !== "+"), family, f.filename)) { if (before.has(key(d))) twice.add(key(d)); before.set(key(d), d); }
      for (const d of definitions(lines.filter((l) => l.mark !== "-"), family, f.filename)) { if (after.has(key(d))) twice.add(key(d)); after.set(key(d), d); }
    }
  }
  const out: Asked[] = [], say = (d: Def) => `${d.name}(${(d.params ?? []).join(", ").replace(/\s+/g, " ")})`;
  for (const [k, d] of before) {
    if (!shaped(d.name) || twice.has(k)) continue;
    const now = after.get(k);
    if (!now) out.push({ name: d.name, family: d.family, how: "gone", path: d.path });
    else if (d.params && now.params && breaks(d.params, now.params, d.family)) out.push({ name: d.name, family: d.family, how: "changed", path: now.path, was: say(d), now: say(now) });
  }
  for (const [k, d] of after) if (d.top && shaped(d.name) && !before.has(k) && !twice.has(k)) out.push({ name: d.name, family: d.family, how: "added", path: d.path, takes: d.params ?? undefined });
  return out.slice(0, 120);
}

/** `url` and `u` are the same thing asked for. `path` and `code` aren't, whatever the function is called. */
function alike(a: string[], b: string[]) {
  const word = (p: string) => /^[&*.\s]*(?:mut\s+)?([\w$]+)/.exec(p)?.[1]?.toLowerCase() ?? p.replace(/\s+/g, "");
  return a.length === b.length && a.every((p, i) => { const x = word(p), y = word(b[i]!); return x.startsWith(y) || y.startsWith(x); });
}
const COMMENT = /^\s*(?:#|\/\/|\/?\*|"""|''')/;
const lineOf = (text: string, i: number) => { let n = 1; for (let k = text.indexOf("\n"); k >= 0 && k < i; k = text.indexOf("\n", k + 1)) n++; return n; };
/** Shown every file as the pull request leaves it, then asked what it saw. */
export class RepoReader {
  private readonly paths: string[] = [];
  private readonly find: RegExp | null;
  private readonly by = new Map<string, Asked>();
  private readonly uses = new Map<Asked, Place[]>();
  private readonly homes = new Map<Asked, Array<Place & { top: boolean; takes: string[] | null }>>();
  private readonly mine: Set<string>;
  constructor(names: Asked[], touched: string[]) {
    this.mine = new Set(touched);
    for (const n of names) this.by.set(`${n.family}:${n.name}`, n);
    const words = [...new Set(names.map((n) => n.name))].sort((a, b) => b.length - a.length);
    this.find = words.length ? new RegExp(`(?<![\\w$])(${words.map((w) => w.replace(/\$/g, "\\$")).join("|")})(?![\\w$])`, "g") : null;
  }
  wants(path: string, size: number) { this.paths.push(path); return Boolean(this.find && familyOf(path)) && size <= 2 << 20; }
  look(path: string, text: string) {
    const family = familyOf(path); if (!family || !this.find) return;
    let seen = 0;
    for (const m of text.matchAll(this.find)) {
      // A bundle can say a name a hundred thousand times. Past this it's not somebody's code to fix.
      if (++seen > 2_000) break;
      const n = this.by.get(`${family}:${m[1]}`); if (!n) continue;
      const from = text.lastIndexOf("\n", m.index - 1) + 1, end = text.indexOf("\n", m.index), line = text.slice(from, end < 0 ? undefined : end);
      if (line.length > 2_000 || /\S\s{80,}\S/.test(line) || COMMENT.test(line)) continue;
      const place = { path, line: lineOf(text, m.index), text: line.trim().slice(0, 160) }, def = HEAD[family].exec(line), add = <T,>(to: Map<Asked, T[]>, v: T) => { const have = to.get(n); if (have) have.push(v); else to.set(n, [v]); };
      if (def && (def[2] ?? def[3]) === n.name) add(this.homes, { ...place, top: !def[1], takes: params(text.slice(from + def[0].length, from + def[0].length + 4000)) });
      // A call, not a mention: `parse(` or `parse::<T>(`.
      else if (/^\s*(?:::<[^>]*>|<[^>()]*>)?\s*\(/.test(text.slice(m.index + n.name.length, m.index + n.name.length + 80))) add(this.uses, place);
    }
  }
  answer(commit: string | null): Neighbours {
    const left: Left[] = [], twins: Twin[] = [], users = new Set<string>();
    for (const n of this.by.values()) {
      const homes = this.homes.get(n) ?? [], away = (this.uses.get(n) ?? []).filter((p) => !this.mine.has(p.path) && !ASIDE.test(p.path));
      if (n.how === "added") {
        const twin = homes.find((h) => h.top && !this.mine.has(h.path) && !TEST.test(h.path) && !ASIDE.test(h.path) && Boolean(n.takes && h.takes && alike(n.takes, h.takes)));
        if (twin && !TEST.test(n.path)) twins.push({ ...n, place: { path: twin.path, line: twin.line, text: twin.text } });
        // Two functions with one name: no telling which of them a call means.
      } else if (away.length && homes.length === (n.how === "gone" ? 0 : 1)) {
        for (const p of away) users.add(p.path);
        left.push({ ...n, count: away.length, files: new Set(away.map((p) => p.path)).size, places: [...away].sort((a, b) => Number(TEST.test(a.path)) - Number(TEST.test(b.path)) || (a.path < b.path ? -1 : a.path > b.path ? 1 : a.line - b.line)).slice(0, 5) });
      }
    }
    return { commit, files: this.paths.length, left: left.sort((a, b) => b.count - a.count), twins, map: this.paths.sort().map((p) => (users.has(p) ? 2 : this.mine.has(p) ? 1 : 0)) };
  }
}
