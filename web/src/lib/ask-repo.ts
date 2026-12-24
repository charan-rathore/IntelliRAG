/**
 * Ask a whole public repo, in the visitor's browser: its README, contributing
 * guide and docs come straight from GitHub, are searched as one text by the
 * same engine the lab runs, and an answer is traced back to its file and line.
 * One GitHub API call for the list of files; the files themselves don't count.
 */
import { askDocument, bones, type AskResult } from "./landing-ask";
import { readmeOf } from "./landing-repo";
import { plainQuestion } from "./rag/plain-question";
import type { Quote } from "./readme-asks";
import { contentTokens } from "./rag/text";

export type Doc = { path: string; text: string };
export type Library = { repo: string; docs: Doc[]; /** Docs the repo has that weren't read, because there are too many. */ left: number };
export type Answer = { question: string; outcome: "found" | "refused"; quotes: Quote[]; absent: string[]; path: string | null; lines: number[]; /** Other places that talk about it. */ also: Array<{ path: string; line: number; heading: string | null }>; /** The code the docs show right after it. */ example?: { code: string; line: number }; ms: number };

const MAX_FILES = 100, MAX_CHARS = 1_600_000;
const DOC = /\.(?:md|mdx|markdown|rst|txt)$|(?:^|\/)(?:README|CONTRIBUTING)$/i;
/** Not documentation, or the same documentation again in another language. */
const SKIP = /^(?:external|externals|extern|deps|subprojects|submodules)\/|(?:^|\/)(?:node_modules|bower_components|vendor|vendored|(?:3rd|third)[-_]?part(?:y|ies)|fixtures?|__tests__|tests?|test-data|testdata|snapshots?|blog|templates?|template-[\w-]+|create-[\w-]+|i18n|locales?|translations?|_?archived?|requirements|announce(?:ments)?|releases?|release[-_]notes|whats?[-_]?new|changelogs?|changes)(?:\/|$)|(?:^|\/)(?:pull_request_template|issue_template|commit-convention|security|code[-_]of[-_]conduct|changes|changelog|history|news|releases?|release-notes|authors|contributors|codeowners|license|licence|copying|notice|third[-_]party.*|requirements.*|release[-_.]?\d.*|whats?[-_]?new.*|robots|cmakelists|humans|backers|sponsors)\.[a-z]+$|(?:^|\/)(?:docs?\/)?(?:zh|ja|ko|fr|es|de|pt|ru|it|tr|vi|id|pl|ar|fa|hi|uk|nl|cs)(?:[-_][a-z]{2,4})?\/|\.(?:zh|ja|ko|fr|es|de|pt|ru|it|tr|vi|id|pl|ar|fa|hi|uk|cn)(?:[-_][a-z]{2,4})?\.md$|readme[-_.](?!md)[a-z]{2}(?:[-_][a-z]{2,4})?\.md$/i;

/** What to read, most useful first. */
export function docsWorthReading(files: Array<{ path: string; size?: number }>): string[] {
  const rank = (p: string) => /^readme(?:\.|$)/i.test(p) ? 0 : /(?:^|\/)contributing(?:\.|$)/i.test(p) ? 1 : /(?:^|\/)(?:install|getting[-_]?started|quick[-_]?start|usage|guides?|how[-_]?to|tutorials?|faq|index|intro|config)/i.test(p) ? 2 : /^(?:docs?|documentation|website|site)\//i.test(p) ? 3 : 4;
  return files.filter((f) => DOC.test(f.path) && !SKIP.test(f.path) && (f.size ?? 0) < 400_000 && (f.size === undefined || f.size > 40))
    .sort((a, b) => rank(a.path) - rank(b.path) || a.path.split("/").length - b.path.split("/").length || a.path.localeCompare(b.path)).map((f) => f.path);
}

/**
 * reStructuredText (Python's docs) as the engine reads Markdown: titles marked
 * as titles, images and link targets blanked. Every line keeps its number.
 */
export function asMarkdown(path: string, text: string): string {
  if (!/\.rst$/i.test(path) && !(/\.txt$/i.test(path) && /^[=\-~^]{4,}$/m.test(text))) return text;
  const lines = text.split("\n"), rule = (l: string | undefined) => !!l && /^([=\-~^"'*+#`.:_])\1{2,}\s*$/.test(l), marks: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]!;
    if (l.trim() && !/^\s/.test(l) && !rule(l) && rule(lines[i + 1]) && lines[i + 1]!.trim().length >= l.trim().length - 2) {
      const over = rule(lines[i - 1]) && lines[i - 1]![0] === lines[i + 1]![0], mark = (over ? "^" : "") + lines[i + 1]![0];
      if (!marks.includes(mark)) marks.push(mark);
      if (over) lines[i - 1] = "";
      lines[i] = `${"#".repeat(Math.min(6, marks.indexOf(mark) + 1))} ${l.trim()}`; lines[++i] = "";
    } else if (/^\s*\.\. (?:code-block|code|sourcecode|parsed-literal|prompt)::/.test(l)) {
      // A listing, not a sentence: fenced, so nobody is answered with ".. code-block:: sh".
      const deep = /^\s*/.exec(l)![0].length, more = (n: number) => /^\s*/.exec(lines[n]!)![0].length > deep;
      let end = i; for (let n = i + 1; n < lines.length && (!lines[n]!.trim() || more(n)); n++) if (lines[n]!.trim()) end = n;
      if (end > i && end + 1 < lines.length && !lines[end + 1]!.trim()) { lines[i] = "```" + (/::\s*(\w+)/.exec(l)?.[1] ?? ""); lines[end + 1] = "```"; i = end + 1; } else lines[i] = "";
    } else if (/^\s*\.\. (?:note|tip|warning|important|caution|danger|attention|hint|seealso|versionadded|versionchanged|deprecated|admonition|rubric)::/.test(l)) {
      lines[i] = l.replace(/^(\s*)\.\. [\w-]+::\s*/, "$1");
    } else if (/^\s*\.\. (?:image|figure|toctree|contents|currentmodule|module|raw|include|_[^:]+|\|[^|]+\| image)::?/.test(l)) {
      const deep = /^\s*/.exec(l)![0].length; lines[i] = "";
      while (i + 1 < lines.length && (!lines[i + 1]!.trim() ? !!lines[i + 2]?.trim() && /^\s*/.exec(lines[i + 2]!)![0].length > deep : /^\s*/.exec(lines[i + 1]!)![0].length > deep)) lines[++i] = "";
    } else lines[i] = l.replace(/:(?:[a-z]+:)?[a-z]+:`~?([^`<]+?)(?:\s*<[^>]*>)?`/g, "`$1`").replace(/`([^`<]+?)\s*<https?:[^>]*>`__?/g, "$1").replace(/`([^`<>]+)`__?(?!\w)/g, "$1");
  }
  return lines.join("\n");
}

export async function readRepo(repo: string, onRead?: (done: number, of: number) => void): Promise<Library | null> {
  const listed = await fetch(`https://api.github.com/repos/${repo}/git/trees/HEAD?recursive=1`).then((r) => (r.ok ? (r.json() as Promise<{ tree: Array<{ path: string; type: string; size?: number }> }>) : null)).catch(() => null);
  const readme = await readmeOf(repo).catch(() => null);
  if (!readme && !listed) return null;
  const all = listed ? docsWorthReading(listed.tree.filter((e) => e.type === "blob")) : ["CONTRIBUTING.md", ".github/CONTRIBUTING.md", "docs/README.md"];
  const want = all.filter((p) => p.toLowerCase() !== readme?.file.toLowerCase()).slice(0, MAX_FILES - 1), got = new Map<string, string>();
  let done = 0, size = readme?.text.length ?? 0;
  const queue = [...want];
  await Promise.all(Array.from({ length: 12 }, async () => {
    for (let path = queue.shift(); path; path = queue.shift()) {
      const text = size < MAX_CHARS ? await fetch(`https://raw.githubusercontent.com/${repo}/HEAD/${path.split("/").map(encodeURIComponent).join("/")}`).then((r) => (r.ok ? r.text() : "")).catch(() => "") : "";
      if (text.trim() && !text.includes("\u0000")) { size += text.length; got.set(path, text.replace(/\r\n?/g, "\n")); }
      onRead?.(++done, want.length);
    }
  }));
  // The listing knows the README's real name; "readme.md" and "README.md" are different files to GitHub.
  const first = readme && { path: listed?.tree.find((e) => e.path.toLowerCase() === readme.file.toLowerCase())?.path ?? readme.file, text: readme.text };
  const docs = [...(first ? [first] : []), ...want.filter((p) => got.has(p)).map((path) => ({ path, text: got.get(path)! }))];
  return docs.length ? { repo, docs, left: listed ? Math.max(0, all.length - docs.length) : 0 } : null;
}

type Whole = { of: Library; text: string; starts: number[]; bare: string; at: number[] };
let joined: Whole | null = null;
/** All the docs as one text, the line each file starts on, and the letters alone with the line each came from. */
function whole(lib: Library): Whole {
  if (joined?.of === lib) return joined;
  const starts: number[] = []; let line = 0;
  const text = lib.docs.map((d) => { starts.push(line); const t = `${asMarkdown(d.path, d.text).trimEnd()}\n\n`; line += t.split("\n").length - 1; return t; }).join("");
  const at: number[] = []; let bare = "";
  for (const l of text.split("\n")) { at.push(bare.length); bare += bones(l); }
  return (joined = { of: lib, text, starts, bare, at });
}
/** The last index in a rising list whose value is at most n. */
const under = (list: number[], n: number) => { let lo = 0, hi = list.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (list[m]! <= n) lo = m; else hi = m - 1; } return lo; };

/** The lines a quote is on, however it was wrapped. */
function linesOf(w: Whole, quote: string, section = 0): number[] {
  const want = bones(quote);
  // "MIT" is too short to look for inside other words, so it has to be the whole line.
  if (want && want.length < 4) { const i = w.at.findIndex((from, n) => w.bare.slice(from, w.at[n + 1]) === want); return i < 0 ? [] : [i]; }
  for (const n of [want.length, 60, 32]) {
    if (n > want.length || want.length < 4) continue;
    // Docs repeat themselves ("Example response:"), so the copy in the section that answered comes first.
    const start = want.slice(0, n), inside = w.bare.indexOf(start, section), from = inside >= 0 ? inside : w.bare.indexOf(start);
    if (from >= 0) { const a = under(w.at, from), b = under(w.at, from + n - 1); return Array.from({ length: Math.min(8, b - a + 1) }, (_, i) => a + i); }
  }
  return [];
}

/** "How do I install it?" wants the command that names this project, not one for something it needs. */
function installOf(lib: Library, question: string): Quote | null {
  const name = lib.repo.split("/")[1]!, short = name.replace(/(?:\.js|-js|\.py|-python)$/i, "");
  if (!/\binstall\b/i.test(question) || contentTokens(question.replace(new RegExp(short.replace(/[^\w]/g, "\\$&"), "ig"), "")).length > 1) return null;
  const line = new RegExp(`^\\s*(?:[-*]\\s+|[$>]\\s*|\\d+\\.\\s*)?\`{0,2}((?:python3? -m )?(?:pip3? install|npm (?:i|install|create)|pnpm (?:add|create)|yarn add|cargo (?:add|install)|go (?:get|install)|brew install|gem install|uv add|conda install)\\b[^\`#\\n]*?[\\s"'@/]${short.replace(/[^\w]/g, "\\$&")}\\b[^\`#\\n]*)`, "i");
  let best: Quote | null = null;
  for (const d of lib.docs) for (const l of d.text.split("\n")) { const cmd = line.exec(l)?.[1]?.trim(); if (cmd && cmd.length < 90 && (!best || (best.text.includes("-r ") && !cmd.includes("-r ")))) best = { heading: null, text: cmd }; if (best && !best.text.includes("-r ")) return best; }
  return best;
}

const GUIDE = /(?:^|\/)contributing\.(?:md|rst|txt)$|(?:^|\/)contributing$/i;
const RUNS = /^\s*(?:[-*]\s+|[$>]\s*|\d+\.\s*)?((?:[A-Z_]+=\S+\s+)*(?:(?:uv run|poetry run|pipenv run|hatch run|python3? -m|npx|just|make|\.\/)\s*)?(?:pytest|tox|nox|unittest|npm (?:run )?test|npm t|pnpm (?:run )?test|yarn (?:run )?test|bun (?:run )?test|cargo (?:nextest run|test)|go test|gradlew? (?:\w+:)?test|mvn (?:clean )?test|dotnet test|rake test|composer test|hatch test|(?<=make |just )tests?)(?![\w./-])[^`#\n]*)/;
/** "How do I run the tests?" is the first thing a contributor needs, and the answer is a command. */
function testsOf(lib: Library, question: string): { quote: Quote; path: string; line: number } | null {
  if (!/\brun(?:ning)?\b.*\btests?\b|\btests? (?:suite|locally|command)\b/i.test(question) || contentTokens(question.replace(/\b(?:run|running|tests?|suite|local|locally|command|all|unit|project|repo)\b/gi, "")).length) return null;
  // The project's own tests, so its contributing and development pages. A testing tool's manual is about yours.
  const rank = (p: string) => (GUIDE.test(p) ? p.split("/").length : /(?:^|\/)(?:develop(?:ment|ing|er)?|dev(?:-guide)?|hacking|building|testing|contributing[\w-]*)\.(?:md|rst|txt)$/i.test(p) && !/tutorial|how-?to|guide\//i.test(p) ? 10 + p.split("/").length : /^readme/i.test(p) ? 20 : 99);
  for (const d of lib.docs.filter((x) => rank(x.path) < 99).sort((a, b) => rank(a.path) - rank(b.path))) {
    const found: Array<{ cmd: string; line: number; worth: number }> = [];
    let code = false, heading = "";
    asMarkdown(d.path, d.text).split("\n").forEach((l, i) => {
      if (/^\s*(?:```|~~~)/.test(l)) { code = !code; return; }
      if (!code && /^#{1,6} /.test(l)) heading = l;
      const inline = code ? [] : [...l.matchAll(/`([^`]+)`/g)].map((m) => m[1]!), cmd = (code || /^(?: {4}|\t|\s*\$ )/.test(l) ? [l] : inline).map((t) => RUNS.exec(t)?.[1]?.trim()).find(Boolean);
      // The whole suite before one file of it, and the section on testing before a passing mention.
      if (cmd && cmd.length < 90) found.push({ cmd, line: i + 1, worth: (/test/i.test(heading) ? 4 : 0) + (code ? 1 : 0) - (/::|-k |\btest_\w|\w\/\w[\w/]*\.\w+|<|\[|test_name| -E |\btest [a-z]|\b(?:docs|lint\w*)\b/.test(cmd) ? 3 : 0) - cmd.length / 60 });
    });
    const best = found.sort((a, b) => b.worth - a.worth || a.line - b.line)[0];
    if (best) return { quote: { heading: null, text: best.cmd }, path: d.path, line: best.line };
  }
  return null;
}

/** "How do I contribute?" is a whole guide, so it opens the guide: what to do first, and its sections. */
function guideOf(lib: Library, question: string): { quote: Quote; path: string; line: number; also: Answer["also"] } | null {
  if (!/\bcontribut/i.test(question) || contentTokens(question.replace(/\b(?:contribut\w*|start|started|project|repo|help|guide|begin|code|first|pull|request)\b/gi, "")).length) return null;
  const guide = lib.docs.filter((d) => GUIDE.test(d.path)).sort((a, b) => Math.min(b.text.length, 4000) - Math.min(a.text.length, 4000) || a.path.split("/").length - b.path.split("/").length)[0];
  if (!guide || guide.text.length < 400) return null;
  const lines = asMarkdown(guide.path, guide.text).split("\n"), also: Answer["also"] = [], says: Array<{ text: string; line: number }> = [];
  let code = false, section = "", opening: { text: string; line: number } | undefined;
  lines.forEach((l, i) => {
    if (/^\s*(?:```|~~~)/.test(l)) code = !code;
    if (code) return;
    if (/^#{1,6} /.test(l)) section = l;
    const h = /^#{2,3} (.+?)\s*#*$/.exec(l)?.[1];
    if (h && !/conduct|licen[sc]e|contents|thank|sponsor|contact|maintainer/i.test(h)) also.push({ path: guide.path, line: i + 1, heading: h.replace(/\s*\{#.*\}$/, "") });
    const todo = /^\s*(?:[-*]\s+|\d+[.)]\s+)?((?:\W{0,2})(?:Fork|Clone|Create|Open|Install|Set up|Make sure|Check|Look|Pick|Find|Start|Read|Search)\b.{12,}?(?<!e\.g|i\.e)[.!:](?=\s|$))/.exec(l.replace(/^\s*#\.\s+/, "- "))?.[1];
    // Some guides say it inside a paragraph: "To develop locally, fork the repository and clone it".
    const told = l.split(/(?<=[.!?])\s+(?=[A-Z])/).find((x) => /\b(?:fork|clone)\b.*\brepo|\brepo\w*\b.*\b(?:fork|clone)\b/i.test(x) && x.length < 220);
    if (!opening && told) opening = { text: told.replace(/^\W+/, ""), line: i + 1 };
    if (todo && todo.length < 220 && !/release|publish|maintainer/i.test(section + l)) says.push({ text: todo, line: i + 1 });
  });
  const first = says.find((x) => /\b(?:fork|clone)\b/i.test(x.text)) ?? opening ?? says[0];
  return first ? { quote: { heading: null, text: first.text }, path: guide.path, line: first.line, also: also.slice(0, 6) } : null;
}

/** Someone who asks how wants to see it done. The first listing after the answer, before the next title. */
export function exampleAfter(text: string, line: number): Answer["example"] {
  const lines = text.split("\n");
  for (let i = line; i < Math.min(lines.length, line + 24); i++) {
    if (/^#{1,6} /.test(lines[i]!)) return undefined;
    const fence = /^\s*(```|~~~)/.exec(lines[i]!)?.[1];
    if (!fence) continue;
    const end = lines.findIndex((l, n) => n > i && l.trim().startsWith(fence)), body = lines.slice(i + 1, end < 0 ? i + 1 : end), pad = Math.min(...body.filter((l) => l.trim()).map((l) => l.search(/\S/)));
    // A page of code isn't an example of one thing, and it's all there in the file.
    return body.some((l) => l.trim()) && body.length <= 24 ? { code: body.map((l) => l.slice(pad)).join("\n").trim(), line: i + 2 } : undefined;
  }
  return undefined;
}

export function askRepo(lib: Library, asked: string): Answer {
  const question = plainQuestion(asked), t0 = performance.now(), w = whole(lib), done = (r: Omit<Answer, "question" | "ms">): Answer => ({ question: asked, ...r, ms: performance.now() - t0 });
  // "Does it support 3.13?" is about 3.13. If no page says it, no page answers it.
  const version = (question.match(/\b\d+\.\d+(?:\.\d+)?\b/g) ?? []).filter((v) => !w.text.includes(v));
  if (version.length) return done({ outcome: "refused", quotes: [], absent: version, path: null, lines: [], also: [] });
  const tests = testsOf(lib, question), guide = tests ? null : guideOf(lib, question), known = tests ?? guide;
  if (known) return done({ outcome: "found", quotes: [known.quote], absent: [], path: known.path, lines: [known.line], also: guide?.also ?? [] });
  const own = installOf(lib, question), r: Pick<AskResult, "outcome" | "quotes" | "absent" | "near" | "from"> = own ? { outcome: "found", quotes: [own], absent: [] } : askDocument(w.text, question, lib.repo, true), section = r.from ? Math.max(0, w.bare.indexOf(bones(r.from).slice(0, 80))) : 0, hits = r.outcome === "found" ? r.quotes.map((q) => linesOf(w, q.text, section)) : [];
  const first = hits.find((h) => h.length)?.[0];
  if (first === undefined) return done({ outcome: r.outcome, quotes: r.quotes, absent: r.absent, path: null, lines: [], also: [] });
  const file = under(w.starts, first), from = w.starts[file]!, to = w.starts[file + 1] ?? Infinity;
  const also = (r.near ?? []).flatMap((n) => { const l = linesOf(w, n.text)[0]; if (l === undefined) return []; const f = under(w.starts, l); return [{ path: lib.docs[f]!.path, line: l - w.starts[f]! + 1, heading: n.heading }]; }).filter((n, i, all) => all.findIndex((o) => o.path === n.path && o.heading === n.heading) === i);
  const lines = [...new Set(hits.flat())].filter((n) => n >= from && n < to).map((n) => n - from + 1).sort((a, b) => a - b);
  const example = !own && /\bhow\b|\bexample\b/i.test(question) ? exampleAfter(asMarkdown(lib.docs[file]!.path, lib.docs[file]!.text), hits.find((h) => h.length)!.at(-1)! - from + 1) : undefined;
  return done({ outcome: r.outcome, quotes: r.quotes, absent: r.absent, path: lib.docs[file]!.path, lines, also, ...(example ? { example } : {}) });
}

export type Thread = { number: number; title: string; url: string; open: boolean; pull: boolean };
/** Where the docs are silent, someone may have asked. GitHub allows a visitor ten of these a minute. */
export async function askedBefore(repo: string, question: string): Promise<Thread[]> {
  const words = question.replace(/[^\w\s.-]/g, " ").split(/\s+/).filter((w) => w.length > 2 && !/^(?:how|what|why|when|where|who|does|can|the|and|for|with|this|that|are|you|use|get|its?|from|into|should|would|there|is|do)$/i.test(w)).slice(0, 5);
  if (!words.length) return [];
  const found = await fetch(`https://api.github.com/search/issues?per_page=5&q=${encodeURIComponent(`repo:${repo} ${words.join(" ")}`)}`).then((r) => (r.ok ? (r.json() as Promise<{ items: Array<{ number: number; title: string; html_url: string; state: string; pull_request?: unknown }> }>) : null)).catch(() => null);
  return (found?.items ?? []).map((i) => ({ number: i.number, title: i.title, url: i.html_url, open: i.state === "open", pull: !!i.pull_request }));
}
