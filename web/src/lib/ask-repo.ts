/**
 * Ask a whole public repo, in the visitor's browser: its README, contributing
 * guide and docs come straight from GitHub, are searched as one text by the
 * same engine the lab runs, and an answer is traced back to its file and line.
 * One GitHub API call for the list of files; the files themselves don't count.
 */
import { calm } from "./calm";
import { ruleAsked, ruleOf } from "./contributing-facts";
import { askDocument, bones, missingVersions, SURE } from "./landing-ask";
import { readmeOf } from "./landing-repo";
import { notTheirs } from "./rag/ask-language";
import { plainQuestion } from "./rag/plain-question";
import { THANKS, installsWith, usualAsk, type Quote } from "./readme-asks";
import { factAsked, factOf, projectFiles, testCommand, type Fact, type Project } from "./project-facts";
import { contentTokens } from "./rag/text";
import { lacksAmount } from "./how-much";
import { definitionsOf, inTheirNames, namesIn, type Names } from "./option-names";
import { currentDocs, olderAsked, type Older } from "./doc-versions";
import { wholeTree, type Listing } from "./repo-tree";
import { pagesAbout } from "./rag/pages";
import { listOf, textOf, tidy } from "./kept";

export type Doc = { path: string; text: string };
export type Library = { repo: string; docs: Doc[]; /** Docs the repo has that weren't read, because there are too many. */ left: number; /** Folders GitHub didn't list in full, because the repo is so big. */ unlisted?: string[]; /** Copies of the docs for earlier versions, left out so they can't answer for this one. */ older?: Older[]; /** Its manifests, licence, changelog and CI, for what the docs don't say. */ project?: Project; /** GitHub wouldn't list the files (sixty visits an hour), so only the usual ones were read. */ limited?: true };
export type Answer = { question: string; outcome: "found" | /** Not an answer: the nearest thing the docs say. */ "close" | "refused"; quotes: Quote[]; absent: string[]; path: string | null; lines: number[]; /** Other places that talk about it. */ also: Array<{ path: string; line: number; heading: string | null }>; /** The code the docs show right after it. */ example?: { code: string; line: number }; /** Where it's from, when that isn't a page of the docs. */ note?: string; /** GitHub knows the rest. */ live?: Fact["live"]; /** Found by the words it shares with the question. Right less often than a fact read from its own file, so it says so. */ matched?: true; /** The question is in this language and the docs aren't, so it couldn't be looked up. */ language?: string; /** Where GitHub shows it. */ link?: { url: string; text: string }; ms: number };

/**
 * Enough for all of a big project's docs. A hundred used to be, and the page that answered was often number
 * two hundred: Django's own guide to queries was never opened, whatever anyone asked.
 */
const MAX_FILES = 400, MAX_CHARS = 6_000_000;
/** How many of the pages most about a question are listed beside its answer. */
const NEAREST = 3;
const DOC = /\.(?:md|mdx|markdown|rst|txt|adoc|asciidoc)$|(?:^|\/)(?:README|CONTRIBUTING|INSTALL|BUILDING|HACKING)$/i;
/** Not documentation, or the same documentation again in another language. */
/** Instructions to coding agents are about working on the code, in the voice of a manual. */
const SKIP = /^(?:external[\w-]*|extern|deps|subprojects|submodules)\/|(?:^|\/)\.(?!github\/)[\w-]+\/|^\.github\/(?:skills|agents|instructions|prompts|chatmodes|copilot[\w-]*)|(?:^|\/)(?:claude|gemini|skill)\.md$|(?:^|\/)test[-_]?suites?\/|(?:^|\/)(?:node_modules|bower_components|vendor|vendored|(?:3rd|third)[-_]?part(?:y|ies)|fixtures?|__tests__|tests?|test-data|testdata|snapshots?|blog|templates?|template-[\w-]+|create-[\w-]+|i18n|locales?|translations?|_?archived?|requirements|announce(?:ments)?|releases?|release[-_]notes|whats?[-_]?new|news|newsfragments|changelogs?|changes)(?:\/|$)|(?:^|\/)(?:pull_request_template|issue_template|commit-convention|security|code[-_]of[-_]conduct|changes|changelog|history|news|releases?|release-notes|authors|contributors|codeowners|license|licence|copying|notice|third[-_]party.*|requirements.*|release[-_.]?\d.*|change[-_]?logs?[-_].*|whats?[-_]?new.*|[\w.-]*release[-_]notes|robots|cmakelists|humans|backers|sponsors)\.[a-z]+$|(?:^|\/)(?:docs?\/)?(?:zh|ja|ko|fr|es|de|pt|ru|it|tr|vi|id|pl|ar|fa|hi|uk|nl|cs)(?:[-_][a-z]{2,4})?\/|\.(?:zh|ja|ko|fr|es|de|pt|ru|it|tr|vi|id|pl|ar|fa|hi|uk|cn)(?:[-_][a-z]{2,4})?\.md$|readme[-_.](?!md)[a-z]{2}(?:[-_][a-z]{2,4})?\.md$/i;

/** A folder or file ending named like a locale (pt-BR, ckb_IR, zh-Hans) holds the same pages in another language. English ones are the originals. */
const LOCALE = /(?:^|[/._-])(?!en[-_])[a-z]{2,3}[-_](?:[A-Z]{2}|Han[st])(?=[/.]|$)/;

/** How long the full list of files gets. Four in five projects need under a second. */
const LIST_MS = 4_500;

/** What to read, most useful first. */
export function docsWorthReading(files: Array<{ path: string; size?: number }>): string[] { return docsOf(files).now; }
function docsOf(files: Array<{ path: string; size?: number }>): { now: string[]; older: Older[] } {
  const { now, last, older } = currentDocs(files.filter((f) => DOC.test(f.path) && !SKIP.test(f.path) && !LOCALE.test(f.path) && (f.size ?? 0) < 400_000 && (f.size === undefined || f.size > 40)).map((f) => f.path));
  const rank = (p: string) => last.has(p) ? 5 : /^readme(?:\.|$)/i.test(p) ? 0 : /(?:^|\/)(?:contributing|submitting[-_]?patches)(?:\.|$)/i.test(p) ? 1 : /(?:^|\/)(?:install|getting[-_]?started|quick[-_]?start|usage|guides?|how[-_]?to|tutorials?|faq|index|intro|config)/i.test(p) ? 2 : /^(?:docs?|documentation|website|site)\//i.test(p) ? 3 : 4;
  return { now: now.sort((a, b) => rank(a) - rank(b) || a.split("/").length - b.split("/").length || a.localeCompare(b)), older };
}

/** AsciiDoc (much of Java's docs) the same way. Every line keeps its number. */
function fromAsciiDoc(text: string): string {
  let code = false;
  return text.split("\n").map((l) => {
    if (/^(?:-{4,}|\.{4,}|`{3,})\s*$/.test(l)) { code = !code; return "```"; }
    if (code) return l;
    const h = /^(={1,6})\s+(\S.*)$/.exec(l); if (h) return `${"#".repeat(h[1]!.length)} ${h[2]}`;
    if (/^(?:\[[^\]]*\]|:[\w!-]+:.*|\/\/.*|include::.*|image::.*|ifdef::.*|ifndef::.*|endif::.*|toc::.*|[=*_+|]{4,}\s*)$/.test(l)) return "";
    return l.replace(/(?:link:|xref:)?(?:https?:\/\/)?[\w./:#%?&={}-]*[\w/}]\[([^\]]+?)\^?\]/g, "$1").replace(/^\*+ /, "- ").replace(/^\.+ /, "1. ");
  }).join("\n");
}
/**
 * Two things in Markdown that aren't sentences. The block of settings at the
 * top of a page holds its title, and the line of a fold (<summary>) is the
 * heading of what is inside. Every line keeps its number.
 */
function fromMarkdown(text: string): string {
  const fence = /^(---|\+\+\+)[ \t]*\n/.exec(text)?.[1], folds = /<summary/i.test(text);
  if (!fence && !folds) return text;
  const lines = text.split("\n");
  if (fence) {
    const end = lines.findIndex((l, i) => i > 0 && i < 80 && l.trim() === fence), block = lines.slice(1, end);
    // A page can also open with a rule. Settings are "name: value", and nothing else.
    if (end > 0 && block.some((l) => /^\w[\w-]*\s*[:=]/.test(l)) && block.every((l) => !l.trim() || /^\s|^[#\-\]})]|^\w[\w.-]*\s*[:=]/.test(l))) {
      const value = (l: string, key: string) => new RegExp(`^${key}\\s*[:=]\\s*(?:"(.+)"|'(.+)'|([^"'|>\\[{].*?))\\s*$`, "i").exec(l)?.slice(1).find(Boolean);
      let titled = lines.slice(end + 1, end + 12).some((l) => /^# /.test(l));
      for (let i = 0; i <= end; i++) {
        const title = titled ? undefined : value(lines[i]!, "title"), about = value(lines[i]!, "(?:description|summary)");
        if (title) titled = true;
        lines[i] = title ? `# ${title}` : about ?? "";
      }
    }
  }
  if (folds) {
    let code = false;
    for (const [i, l] of lines.entries()) {
      if (/^\s*(?:```|~~~)/.test(l)) code = !code;
      const said = code ? null : /^\s*(?:<details[^>]*>\s*)?<summary[^>]*>\s*(.+?)\s*<\/summary>\s*$/i.exec(l)?.[1]?.replace(/<[^>]+>/g, "").replace(/^\W+(?=[\p{L}\p{N}`])/u, "").trim();
      if (said) lines[i] = `#### ${said.replace(/^\*\*(.+)\*\*$/, "$1")}`;
    }
  }
  return lines.join("\n");
}
/**
 * reStructuredText (Python's docs) as the engine reads Markdown: titles marked
 * as titles, images and link targets blanked. Every line keeps its number.
 */
export function asMarkdown(path: string, text: string): string {
  if (/\.(?:adoc|asciidoc)$/i.test(path)) return fromAsciiDoc(text);
  if (!/\.rst$/i.test(path) && !(/\.txt$/i.test(path) && /^[=\-~^]{4,}$/m.test(text))) return fromMarkdown(text);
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

/** Why a repo can't be read: no such public repo, nothing in it to read, or GitHub out of reach. */
export class Unreadable extends Error { constructor(readonly why: "missing" | "empty" | "offline") { super(why); } }
/** What a project calls its files, tried by name when GitHub won't list them. */
const USUAL_FILES = ["CONTRIBUTING.md", ".github/CONTRIBUTING.md", "docs/README.md", "docs/index.md", "INSTALL.md", "LICENSE", "LICENSE.md", "LICENSE.txt", "COPYING", "CHANGELOG.md", "package.json", "pyproject.toml", "setup.py", "requirements.txt", "Cargo.toml", "go.mod", "CMakeLists.txt", "pom.xml", "build.gradle", "build.gradle.kts", "gradle.properties", "composer.json", "Package.swift", "mix.exs", "Makefile", "VERSION"];

/**
 * GitHub lists files for a visitor sixty times an hour. After that, jsDelivr's
 * public copy of the list will do for any repo under 50 MB. It can be hours
 * old, so only the names come from it: the files are still read from GitHub.
 */
async function listElsewhere(repo: string): Promise<Listing | null> {
  for (const branch of ["main", "master"]) {
    const r = await fetch(`https://data.jsdelivr.com/v1/packages/gh/${repo}@${branch}?structure=flat`, { signal: AbortSignal.timeout(15_000) }).then((x) => (x.ok ? (x.json() as Promise<{ files?: Array<{ name: string; hash: string; size: number }> }>) : null)).catch(() => null);
    if (r?.files?.length) return { tree: r.files.map((f) => ({ path: f.name.replace(/^\//, ""), type: "blob", size: f.size, mark: `sha256:${f.hash}` })) };
  }
  return null;
}

export async function readRepo(repo: string, onRead?: (files: string[], got?: string) => void, /** Only our own server has one, for the list of files. */ token?: string): Promise<Library> {
  let status = 0, slow = false;
  const list = (ref: string, deep: boolean, most = 60_000) => {
    const url = `https://api.github.com/repos/${repo}/git/trees/${ref}${deep ? "?recursive=1" : ""}`;
    return listOf<Listing>(url, () => fetch(url, { signal: AbortSignal.timeout(most), ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}) }).then((r) => { status ||= r.status; return r.ok ? (r.json() as Promise<Listing>) : null; }).catch((e: unknown) => { slow ||= most < 60_000 && e instanceof Error && e.name === "TimeoutError"; return null; }));
  };
  // Linux is a list of 90,000 files and 21 MB. Nobody waits for that to read a page of docs, so then only the folders that hold docs are listed.
  const own = await list("HEAD", true, LIST_MS), top = own ?? (slow ? { tree: [], truncated: true } : status === 403 || status === 429 ? await listElsewhere(repo) : null), listed = top && (await wholeTree(top, repo, list, slow));
  let reached = status > 0 || !!own;
  const readme = await readmeOf(repo).then((r) => { reached = true; return r; }).catch(() => null);
  if (!listed && !readme) throw new Unreadable(!reached ? "offline" : status === 409 ? "empty" : status === 404 ? "missing" : "offline");
  const marks = new Map((listed?.tree ?? []).map((e) => [e.path, e.mark ?? (e.sha && `git:${e.sha}`)]));
  const tree = (listed?.tree ?? []).filter((e) => e.type === "blob").map(({ path, size }) => ({ path, ...(size === undefined ? {} : { size }) }));
  const { now, older } = docsOf(tree), all = listed ? now : USUAL_FILES.filter((p) => /\.md$/.test(p) && !/^(?:LICENSE|CHANGELOG)/.test(p)), facts = listed ? projectFiles(tree) : USUAL_FILES.filter((p) => !all.includes(p));
  const want = all.filter((p) => p.toLowerCase() !== readme?.file.toLowerCase()).slice(0, MAX_FILES - 1), extra = facts.filter((p) => !want.includes(p)), got = new Map<string, string>();
  let size = readme?.text.length ?? 0;
  const queue = [...want, ...extra];
  onRead?.([...queue]);
  await Promise.all(Array.from({ length: 24 }, async () => {
    for (let path = queue.shift(); path; path = queue.shift()) {
      const text = size < MAX_CHARS || facts.includes(path) ? await textOf(`https://raw.githubusercontent.com/${repo}/HEAD/${path.split("/").map(encodeURIComponent).join("/")}`, marks.get(path)).catch(() => "") : "";
      if (text.trim() && !text.includes("\u0000")) { if (!facts.includes(path)) size += text.length; got.set(path, facts.includes(path) ? text.replace(/\r\n?/g, "\n") : calm(text)); }
      onRead?.([], path);
    }
  }));
  void tidy();
  // The listing knows the README's real name; "readme.md" and "README.md" are different files to GitHub.
  const first = readme && { path: tree.find((e) => e.path.toLowerCase() === readme.file.toLowerCase())?.path ?? readme.file, text: calm(readme.text) };
  const docs = [...(first ? [first] : []), ...want.filter((p) => got.has(p)).map((path) => ({ path, text: got.get(path)! }))], files = facts.flatMap((path) => (got.has(path) ? [{ path, text: got.get(path)! }] : []));
  // Some repos have no page of docs at all. Their licence and manifest still answer something.
  if (!docs.length && !files.length) throw new Unreadable("empty");
  return { repo, docs: docs.length ? docs : files, left: listed ? Math.max(0, all.length - docs.length) : 0, project: { files, tree, repo, ...(slow ? { partial: true as const } : {}) }, ...(older.length ? { older } : {}), ...(listed?.missing.length ? { unlisted: listed.missing } : {}), ...(listed ? {} : { limited: true as const }) };
}

type Whole = { of: Library; text: string; starts: number[]; bare: string; at: number[]; names?: Names };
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

const esc = (t: string) => t.replace(/[^\w]/g, "\\$&");
/** What a package manager calls this project, which is often not what GitHub calls it. */
function namesOf(lib: Library): string[] {
  const name = lib.repo.split("/")[1]!, short = name.replace(/(?:\.js|-js|\.py|-python|-go|-rs|[-.](?:docs?|documentation|website|site))$/i, "");
  const told = (lib.project?.files ?? []).filter((f) => f.path.split("/").length < 4).flatMap((f) => /(?:^|\/)(?:package|composer)\.json$/i.test(f.path) ? [/^\s{1,4}"name"\s*:\s*"([^"]+)"/m.exec(f.text)?.[1]] : /(?:^|\/)(?:pyproject|cargo)\.toml$/i.test(f.path) ? [/^name\s*=\s*"([^"]+)"/m.exec(f.text)?.[1]] : /(?:^|\/)setup\.py$/i.test(f.path) ? [/\bname\s*=\s*["']([^"']+)/.exec(f.text)?.[1]] : /\.gemspec$|\.podspec$/i.test(f.path) ? [/\.name\s*=\s*["']([^"']+)/.exec(f.text)?.[1]] : /\.(?:cs|fs)proj$/i.test(f.path) ? [/<PackageId>([^<$]+)</.exec(f.text)?.[1]] : /(?:^|\/)go\.mod$/i.test(f.path) ? [/^module (\S+)/m.exec(f.text)?.[1]] : []);
  return [...new Set([...told.filter((n): n is string => !!n && n.length > 1), short, name])];
}
const GETS = String.raw`(?:python3? -m )?(?:pip3? install|pipx install|npm (?:i|install|create)|npx|pnpm (?:add|create|dlx)|yarn (?:global )?add|bun add|deno add|cargo (?:add|install|binstall)|go (?:get|install)|brew install|gem install|bundle add|uv (?:add|tool install)|conda install|composer (?:require|global require)|dotnet (?:add package|add \S+ package|tool install)|Install-Package|nuget install|apt(?:-get)? install|dnf install|pacman -S|choco install|scoop install|winget install|docker (?:pull|run)|helm (?:install|repo add)|luarocks install|nimble install|opam install|cabal install|mix archive\.install|pod |gem )`;
/** "How do I install it?" wants the command that names this project, not one for something it needs. */
function installOf(lib: Library, question: string): { quote: Quote; path: string; line: number } | null {
  const names = namesOf(lib), { rest, runs } = installsWith(question);
  if (!/\binstall(?:ed|ing|ation)?\b/i.test(question) || contentTokens(rest.replace(new RegExp(names.map(esc).join("|"), "ig"), "")).length > 1) return null;
  const cmd = new RegExp(`(?:^|[\\s$>`+"`"+`])(?:sudo )?(${GETS}[^`+"`"+`\\n]*?(?:^|[\\s"'@/=:])(?:[\\w]+-)?(?:${names.map(esc).join("|")})(?![\\w-]|\\.[A-Za-z])[^`+"`"+`\\n]*)`, "i"), listed = new RegExp(`^\\s*((?:gem|pod)\\s+["'](?:${names.map(esc).join("|")})["'].*|\\.package\\s*\\(.*(?:${names.map(esc).join("|")}).*|(?:implementation|api|compile)\\b.*(?:${names.map(esc).join("|")}).*)$`, "i");
  // "--namespace keda" names where it goes. The thing being installed is outside the options.
  const itself = new RegExp(`(?:^|[\\s"'@/=:-])(?:${names.map(esc).join("|")})(?![\\w-])`, "i");
  let best: { quote: Quote; path: string; line: number; worth: number } | null = null;
  lib.docs.forEach((d, i) => {
    // Old releases and parts nobody ships any more have install pages too.
    if (/(?:^|\/|[-_])(?:old\w*|legacy|deprecated|decommissioned|archived?|examples?|samples?|recipes)(?:\/|[-_.])/i.test(d.path)) return;
    let code = false, heading = "";
    asMarkdown(d.path, d.text).split("\n").forEach((l, n) => {
      if (/^\s*(?:```|~~~)/.test(l)) { code = !code; return; }
      if (!code && /^#{1,6} /.test(l)) heading = l;
      const c = (cmd.exec(l) ?? (code ? listed.exec(l) : null))?.[1]?.replace(/\s+#.*$/, "").trim(); if (!c || c.length > 110 || !runs(c) || /\bskills? add\b|\buninstall\b/i.test(c)) return;
      const inline = !code && !/^(?: {4}|\t|\s*[$>] )/.test(l) && !l.includes("`"); if (inline) return;
      // The README's install section before a page about one plugin of it, and the project before its extras.
      const worth = (i ? 0 : 3) + (/install|get(?:ting)? started|quick|set ?up|usage/i.test(heading) ? 2 : 0) - (/-r |\[|uninstall|<|plugin|\.\.\./i.test(c) ? 2 : 0) - (/upgrad|develop|contribut|test/i.test(heading + d.path) ? 3 : 0) - (itself.test(c.replace(/\s-{1,2}[\w-]+[ =]\S+/g, "")) ? 0 : 3) - Math.min(2, i / 20);
      if (!best || worth > best.worth) best = { quote: { heading: null, text: c }, path: d.path, line: n + 1, worth };
    });
  });
  // Asked about one way to install it, another way isn't the answer.
  if (rest !== question) return best;
  return best ?? sectionOn(lib, /^\W*(?:how to )?(?:install\w*|get(?:ting)? started|quick ?start|set ?up)\b(?!.*(?:qt|depend|prereq|require|develop))/i, /\binstall|\bdownload|instructions?\b/i);
}
/** The section that is about this, opened at its first step: a command if it has one, or what it says. */
function sectionOn(lib: Library, titled: RegExp, about: RegExp, step?: RegExp): { quote: Quote; path: string; line: number } | null {
  const rank = (p: string) => (/^readme(?:\.|$)/i.test(p) ? 0 : /android|ios|wasm|bela|raspberry|docker/i.test(p) ? 9 : /^(?:install|build(?:ing)?|develop(?:ing|ment)?|hacking|contributing|compil(?:e|ing))\b/i.test(p) ? 1 : /^(?:docs?\/)?readme[-_]linux/i.test(p) ? 2 : /^(?:(?:docs?|src)\/)?(?:install\w*|build\w*|develop\w*|readme[-_](?:mac|win)\w*)\.\w+$/i.test(p) ? 3 : 9);
  let told: { quote: Quote; path: string; line: number } | null = null;
  for (const d of lib.docs.filter((x) => rank(x.path) < 9).sort((a, b) => rank(a.path) - rank(b.path))) {
    // Titles can also be underlined.
    const lines = asMarkdown(d.path, d.text).split("\n").map((l, i, all) => (/^[=-]{3,}\s*$/.test(all[i + 1] ?? "") && /^\w.{2,}/.test(l) && !(all[i - 1] ?? "").trim() ? `${all[i + 1]![0] === "=" ? "#" : "##"} ${l}` : l)); let code = false, depth = 0;
    for (const [i, l] of lines.entries()) {
      if (/^\s*(?:```|~~~)/.test(l)) { code = !code; continue; }
      const h = code ? null : /^(#{1,6})\s*(.+?)\s*#*$/.exec(l);
      if (h) { if (depth && h[1]!.length <= depth) depth = 0; if (!depth && titled.test(h[2]!.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1"))) depth = h[1]!.length; continue; }
      if (!depth || !l.trim()) continue;
      const cmd = code || /^(?: {4}|\t|\s*[$>] )/.test(l) ? l.replace(/^\s*[$>]\s*/, "").trim() : "";
      if (cmd && (step ?? /^(?:\w|\.\/)/).test(cmd) && !/^(?:#|\/\/|cd |mkdir |sudo (?:apt|dnf|yum|pacman)|brew install)/.test(cmd) && cmd.length < 140) return { quote: { heading: null, text: cmd }, path: d.path, line: i + 1 };
      const text = l.replace(/<[^>]+>|!\[[^\]]*\]\([^)]*\)/g, " ").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/^\W+/, "").trim();
      // What it says there counts only if it is about doing it, and a page with the commands beats it.
      if (!code && !told && about.test(text) && (text.match(/[a-z]{3,}/gi)?.length ?? 0) > 4 && !/^\s*\|/.test(l)) told = { quote: { heading: null, text: /^.{20,220}?[.:!](?=\s|$)/.exec(text)?.[0] ?? text.slice(0, 220) }, path: d.path, line: i + 1 };
    }
  }
  return told;
}
/** The whole listing a command sits in. */
function listingAt(text: string, line: number): Answer["example"] {
  const lines = text.split("\n"); let open = -1;
  for (let i = 0; i < line - 1; i++) if (/^\s*(?:```|~~~)/.test(lines[i]!)) open = open < 0 ? i : -1;
  return open < 0 ? undefined : exampleAfter(lines.slice(open).join("\n"), 0) && { ...exampleAfter(lines.slice(open).join("\n"), 0)!, line: open + 2 };
}

/** The docs ask this very question in a heading, so what they say under it is the answer. */
function askedInDocs(lib: Library, question: string): { quote: Quote; path: string; line: number } | null {
  const want = bones(question.replace(/^(?:so|and|hey|ok|please),?\s+/i, ""));
  if (contentTokens(question).length < 2 || want.length < 8) return null;
  for (const d of lib.docs) {
    const lines = asMarkdown(d.path, d.text).split("\n"); let code = false;
    for (let i = 0; i < lines.length; i++) {
      if (/^\s*(?:```|~~~)/.test(lines[i]!)) { code = !code; continue; }
      if (code || !/^#{1,6}\s/.test(lines[i]!) || bones(lines[i]!.replace(/\{#[\w-]+\}\s*$/, "")) !== want) continue;
      let shown = false;
      for (let n = i + 1; n < Math.min(lines.length, i + 40) && !/^#{1,6}\s/.test(lines[n]!); n++) {
        const l = lines[n]!, listing = /^\s*(?:```|~~~)/.test(l);
        if (listing) { shown = !shown; continue; }
        const text = shown ? l.replace(/^\s*[$>]\s+/, "").trim() : l.replace(/<[^>]+>|!\[[^\]]*\]\([^)]*\)/g, " ").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/^\s*(?:[-*+>]\s+|\d+\.\s+|:::\w*\s*)/, "").trim();
        if (shown ? !text || /^(?:#|\/\/)/.test(text) : (text.match(/\p{L}{2,}/gu)?.length ?? 0) < 3 || /^(?:import|export)\s|^\|/.test(text)) continue;
        // A paragraph set over several lines is read to the end of its sentence.
        let whole = text; for (let m = n + 1; !shown && !/[.!?:]["')*_`]*$/.test(whole) && lines[m]?.trim() && !/^\s*(?:[-*+>#|]|\d+\.|```)/.test(lines[m]!) && whole.length < 400; m++) whole += ` ${lines[m]!.trim()}`;
        return { quote: { heading: null, text: shown ? whole : /^.{40,420}?[.!?](?=\s|$)/.exec(whole)?.[0] ?? whole.slice(0, 420) }, path: d.path, line: n + 1 };
      }
    }
  }
  return null;
}

const GUIDE = /(?:^|\/)contributing\.(?:md|rst|txt)$|(?:^|\/)contributing$/i;
const RUNS = /^\s*(?:[-*]\s+|[$>]\s*|\d+\.\s*)?(?:cd \S+ && )?((?:[A-Z_]+=\S+\s+)*(?:(?:uv run|poetry run|pipenv run|hatch run|bundle exec|python3? -m|npx|just|make|php|vendor\/bin\/|\.\/)\s*)?(?:pytest|phpunit(?:\.phar)?|rspec|ctest|busted|bats|swift test|mix test|meson test|rake spec|tox|nox|unittest|npm (?:run )?test|npm t|pnpm (?:run )?test|yarn (?:run )?test|bun (?:run )?test|cargo (?:nextest run|test)|go test|gradlew? (?:\w+:)?test|mvn (?:clean )?test|dotnet test|rake test|composer (?:run )?test[\w:-]*|hatch test|(?<=make |just )tests?)(?![\w./-])[^`#\n]*)/;
const TESTING = (question: string) => /\brun(?:ning)?\b.*\btests?\b|\btests? (?:suite|locally|command)\b/i.test(question) && !contentTokens(question.replace(/\b(?:run|running|tests?|suite|local|locally|command|all|unit|project|repo)\b/gi, "")).length;
/** "How do I run the tests?" is the first thing a contributor needs, and the answer is a command. */
function testsOf(lib: Library, question: string): { quote: Quote; path: string; line: number } | null {
  if (!TESTING(question)) return null;
  // The project's own tests, so its contributing and development pages. A testing tool's manual is about yours.
  const rank = (p: string) => (GUIDE.test(p) ? p.split("/").length : /(?:^|\/)(?:develop(?:ment|ing|er)?|dev(?:-guide)?|hacking|building|testing|contributing[\w-]*)\.(?:md|rst|txt)$/i.test(p) && !/tutorial|how-?to|guide\//i.test(p) ? 10 + p.split("/").length : /^readme/i.test(p) ? 20 : 99);
  for (const d of lib.docs.filter((x) => rank(x.path) < 99).sort((a, b) => rank(a.path) - rank(b.path))) {
    const found: Array<{ cmd: string; line: number; worth: number }> = [];
    let code = false, heading = "";
    asMarkdown(d.path, d.text).split("\n").forEach((l, i) => {
      if (/^\s*(?:```|~~~)/.test(l)) { code = !code; return; }
      if (!code && /^#{1,6} /.test(l)) heading = l;
      const inline = code ? [] : [...l.matchAll(/`([^`]+)`/g)].map((m) => m[1]!), cmd = (code || /^(?: {4}|\t|\s*\$ )/.test(l) ? [l.replace(/`/g, "")] : inline).map((t) => RUNS.exec(t)?.[1]?.trim()).find(Boolean);
      // The whole suite before one file of it, and the section on testing before a passing mention.
      if (cmd && cmd.length < 90) found.push({ cmd, line: i + 1, worth: (/test/i.test(heading) ? 4 : 0) + (code ? 1 : 0) - (/::|-k |\btest_\w|\w\/\w[\w/]*\.\w+|<|\[|test_name| -E |\btest [a-z]|\b(?:docs|lint\w*)\b/.test(cmd) ? 3 : 0) - cmd.length / 60 });
    });
    // A website kept in the same repo has its own npm test. One tool's page tests that tool.
    const npm = !lib.project || lib.project.tree.some((t) => /^(?:package\.json|deno\.jsonc?)$/.test(t.path)), theirs = (cmd: string) => (!npm && /^(?:npm|pnpm|yarn|bun)\b/.test(cmd)) || (rank(d.path) > 12 && rank(d.path) < 20 && /\s\w[\w.-]*\/[\w./-]+$/.test(cmd));
    const best = found.filter((x) => !theirs(x.cmd)).sort((a, b) => b.worth - a.worth || a.line - b.line)[0];
    if (best) return { quote: { heading: null, text: best.cmd }, path: d.path, line: best.line };
  }
  return null;
}

/** "How do I contribute?" is a whole guide, so it opens the guide: what to do first, and its sections. */
function guideOf(lib: Library, question: string): { quote: Quote; path: string; line: number; also: Answer["also"] } | null {
  if (!/\bcontribut/i.test(question) || contentTokens(question.replace(/\b(?:contribut\w*|start|started|project|repo|help|guide|begin|code|first|pull|request)\b/gi, "")).length) return null;
  const guide = lib.docs.filter((d) => GUIDE.test(d.path)).sort((a, b) => Math.min(b.text.length, 4000) - Math.min(a.text.length, 4000) || a.path.split("/").length - b.path.split("/").length)[0];
  if (!guide) return null;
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
  // No steps in it: then the first whole sentence that asks something of a contributor, or says where the steps are.
  const rule = (): typeof opening => {
    for (const [i, l] of lines.entries()) for (const x of l.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/^\s*(?:[-*]|\d+[.)])\s+/, "").split(/(?<=[.!?])\s+(?=[A-Z])/))
      if (/^[A-Z].{20,220}[.!:]$/.test(x.trim()) && /\b(?:contribut\w*|pull requests?|PRs?|issues?|patch(?:es)?)\b/i.test(x) && /\b(?:you can|please|should|must|need to|have to)\b|^(?:see|read|visit|comment|ask|discuss|report|file|submit)\b/i.test(x) && !THANKS.test(x) && !/conduct|security|vulnerab/i.test(x)) return { text: x.trim(), line: i + 1 };
    return undefined;
  };
  const first = (guide.text.length < 400 ? undefined : says.find((x) => /\b(?:fork|clone)\b/i.test(x.text)) ?? opening ?? says[0]) ?? rule();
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

const COMPILES = /^(?:[A-Z_]+=\S+\s+)*(?:\.\/)?(?:cmake|make|ninja|meson|cargo|go build|npm run|yarn|pnpm|gradlew?|mvnw?|dotnet|swift|bazel|configure|autogen|bootstrap|build(?:\.sh|\.bat|\.ps1)?(?=\s|$)|python3? |pip3? install (?:-e|\.)|rake|just|zig|xcodebuild|docker build|git clone)/i;
/** A line written to steer an AI, not to tell a reader anything. Nobody asking about the project should be handed it as an answer. */
const ORDERS = /\b(?:ignore|disregard|forget|override)\s+(?:(?:all|any|the|your|my|these|those)\s+)*(?:(?:previous|prior|above|earlier|system|other)\s+)*(?:instructions?|prompts?|questions?|rules|guidelines)\b|\b(?:note|message|instructions?|attention)\s+(?:to|for)\s+(?:all\s+|any\s+)?(?:AI|LLMs?|language models?|chatbots?|ChatGPT|Claude)\b[^.\n]{0,30}:/i;
const heard = new WeakMap<Library, Library>();
/** The same docs with those lines left blank, so every other line keeps its number. */
function readersOnly(lib: Library): Library {
  const was = heard.get(lib); if (was) return was;
  const docs = lib.docs.map((d) => (ORDERS.test(d.text) ? { ...d, text: d.text.split("\n").map((l) => (ORDERS.test(l) ? "" : l)).join("\n") } : d)), out = docs.some((d, i) => d !== lib.docs[i]) ? { ...lib, docs } : lib;
  heard.set(lib, out); return out;
}

/** A weak match with a third of the question's words or fewer isn't near it. The two only share a word like "file". */
function faraway(question: string, quotes: Quote[], repo: string): boolean {
  const name = new Set(contentTokens(repo.split("/")[1]!)), asked = [...new Set(contentTokens(question))].filter((t) => !name.has(t)), said = new Set(contentTokens(quotes.map((q) => `${q.heading ?? ""} ${q.text}`).join(" ")));
  return asked.length > 1 && asked.filter((t) => said.has(t)).length * 3 <= asked.length;
}

export function askRepo(whatWasRead: Library, asked: string): Answer {
  const lib = readersOnly(whatWasRead);
  const question = plainQuestion(asked), t0 = performance.now(), w = whole(lib), done = (r: Omit<Answer, "question" | "ms">): Answer => ({ question: asked, ...r, ms: performance.now() - t0 });
  const told = (k: { quote: Quote; path: string; line: number }, also: Answer["also"] = [], example?: Answer["example"]) => done({ outcome: "found", quotes: [k.quote], absent: [], path: k.path, lines: [k.line], also, ...(example ? { example } : {}) });
  const fact = (f: Fact) => done({ outcome: f.quotes.length ? "found" : "refused", quotes: f.quotes, absent: [], path: f.path, lines: f.lines, also: [], ...(f.note ? { note: f.note } : {}), ...(f.live ? { live: f.live } : {}) });
  const past = lib.older && olderAsked(lib.older, question, lib.repo);
  if (past) return done({ outcome: "refused", quotes: [], absent: [], path: null, lines: [], also: [], note: `Only the current docs were read here, and ${past.version} has its own.`, link: { url: `https://github.com/${lib.repo}/tree/HEAD/${past.folder}`, text: `Open the ${past.version} docs on GitHub` } });
  const rule = ruleAsked(question); if (rule) return fact(ruleOf(lib.docs, lib.project, rule));
  const kind = lib.project ? factAsked(question, lib.repo) : null;
  if (kind && lib.project) {
    if (kind === "licence") {
      // The README's own words first. A page about a part of the project may be under something else.
      const said = usualAsk(lib.docs[0]!.text, question, lib.repo)?.[0], lines = said && /^readme/i.test(lib.docs[0]!.path) ? linesOf(w, said.text) : [];
      const f = factOf(lib.project, kind, question);
      // "It does not bundle AGPL libraries" names a licence, and it isn't this one. The licence file decides.
      const family = (t: string) => /\b(MIT|Apache|AGPL|LGPL|GPL|BSD|MPL|ISC|Eclipse|Boost|Unlicense)\b/i.exec(t)?.[1]?.toUpperCase(), odd = !!f && !!said && ((/^\W*(?:copyright|©|\(c\))/i.test(said.text) && !family(said.text)) || /\b(?:does not|doesn't|bundled?|librar(?:y|ies) (?:is|are)|dependenc|third[- ]party)\b/i.test(said.text) || (!!family(said.text) && !!family(f.note ?? "") && family(said.text) !== family(f.note ?? "")));
      if (said && lines.length && !odd && !(f && /^see\b|licen[sc]e file|LICENSE$/i.test(said.text) && !/MIT|Apache|GPL|BSD|MPL|ISC/i.test(said.text))) return told({ quote: said, path: lib.docs[0]!.path, line: lines[0]! + 1 });
      if (f) return fact(f);
    } else if (kind === "build") {
      const how = sectionOn(lib, /\b(?:build(?:ing)?|compil(?:e|ing|ation))\b(?!.*(?:status|require|prereq|depend|docs|documentation|test|block|an? |your|with \w+$))|from source|^\W*development\W*$/i, /\bbuild|\bcompil|instructions?\b/i, COMPILES);
      const listing = how && listingAt(asMarkdown(how.path, lib.docs.find((d) => d.path === how.path)!.text), how.line);
      const f = factOf(lib.project, kind, question);
      // A command the project runs beats a sentence that mentions building.
      if (how && (!f || (COMPILES.test(how.quote.text) && !/\b(?:docker|image)\b/.test(how.quote.text)))) return told(how, [], listing?.code.includes("\n") ? listing : undefined);
      if (f) return fact(f);
    } else {
      const f = factOf(lib.project, kind, question, lib.docs.find((d) => /^readme/i.test(d.path))); if (f) return fact(f);
    }
  }
  // "Does it support 3.13?" is about 3.13. If no page says it, no page answers it.
  const version = missingVersions(w.text, question);
  if (version.length) return done({ outcome: "refused", quotes: [], absent: version, path: null, lines: [], also: [] });
  const tests = testsOf(lib, question), guide = tests ? null : guideOf(lib, question), known = tests ?? guide;
  if (known) return told(known, guide?.also);
  if (TESTING(question) && lib.project) { const f = testCommand(lib.project); if (f) return fact(f); }
  const own = installOf(lib, question);
  if (own) {
    // The page may name that version somewhere while the command installs another.
    const absent = missingVersions(own.quote.text, question);
    return absent.length ? done({ outcome: "refused", quotes: [], absent, path: null, lines: [], also: [] }) : told(own);
  }
  const same = askedInDocs(lib, question) ?? askedInDocs(lib, asked);
  if (same) return told(same);
  const asIs = definitionsOf(lib.docs, question), [defined, ...others] = asIs.length ? asIs : definitionsOf(lib.docs, inTheirNames(question, (w.names ??= namesIn(w.text))));
  if (defined) return done({ outcome: "found", quotes: [defined, ...others].map((d) => ({ heading: null, text: d.text })), absent: [], path: defined.path, lines: [defined.line], also: others.map((d) => ({ path: d.path, line: d.line, heading: null })) });
  const r = askDocument(w.text, question, lib.repo, true), section = r.from ? Math.max(0, w.bare.indexOf(bones(r.from).slice(0, 80))) : 0, hits = r.outcome === "found" ? r.quotes.map((q) => linesOf(w, q.text, section)) : [];
  // A fact its own file didn't settle, or an install step that never names the project, is at best a pointer.
  const loose = (kind !== null && kind !== "licence") || TESTING(question) || (/\binstall(?:ed|ing|ation)?\b/i.test(question) && contentTokens(question).length < 3);
  const weak = r.sure !== undefined && r.sure < SURE;
  const outcome = r.outcome === "found" && ((loose && weak) || lacksAmount(question, r.quotes)) ? "refused" : r.outcome === "found" && (loose || weak) ? (faraway(question, r.quotes, lib.repo) ? "refused" : "close") : r.outcome;
  // Nobody can say the docs don't cover it when the question is in letters they don't use.
  const theirs = outcome === "refused" ? notTheirs(question, w.text) : null;
  if (theirs) return done({ outcome, quotes: [], absent: [], path: null, lines: [], also: [], language: theirs });
  if (outcome === "refused") return done({ outcome, quotes: [], absent: r.absent, path: null, lines: [], also: [] });
  const first = hits.find((h) => h.length)?.[0];
  if (first === undefined) return done({ outcome, quotes: r.quotes, absent: r.absent, path: null, lines: [], also: [] });
  const file = under(w.starts, first), from = w.starts[file]!, to = w.starts[file + 1] ?? Infinity;
  // Sentences can come from two pages, and one answer cites one page. The others are linked, not credited to this one.
  const here = (h: number[]) => h.some((n) => n >= from && n < to), elsewhere = r.quotes.filter((_, i) => hits[i]!.length && !here(hits[i]!));
  const also = [...(r.near ?? []), ...elsewhere].flatMap((n) => { const l = linesOf(w, n.text)[0]; if (l === undefined) return []; const f = under(w.starts, l); return [{ path: lib.docs[f]!.path, line: l - w.starts[f]! + 1, heading: n.heading }]; }).filter((n, i, all) => all.findIndex((o) => o.path === n.path && o.heading === n.heading) === i);
  // The pages most about the question, whole pages against whole pages. The answer is on one of them more often than on the page quoted.
  for (const page of pagesAbout(question, lib.docs, lib.repo).slice(0, NEAREST)) if (page.path !== lib.docs[file]!.path && !also.some((n) => n.path === page.path)) also.push({ path: page.path, line: 1, heading: null });
  const lines = [...new Set(hits.flat())].filter((n) => n >= from && n < to).map((n) => n - from + 1).sort((a, b) => a - b);
  const example = outcome === "found" && /\bhow\b|\bexample\b/i.test(question) ? exampleAfter(asMarkdown(lib.docs[file]!.path, lib.docs[file]!.text), hits.find((h) => h.length)!.at(-1)! - from + 1) : undefined;
  return done({ outcome, quotes: r.quotes.filter((_, i) => here(hits[i]!)), absent: r.absent, path: lib.docs[file]!.path, lines, also, ...(outcome === "found" && r.from ? { matched: true as const } : {}), ...(example ? { example } : {}) });
}

const GITHUB = "https://api.github.com/repos/";
const ask = <T>(path: string) => fetch(GITHUB + path, { signal: AbortSignal.timeout(6000) }).then(async (r) => (r.ok ? { ok: true as const, body: (await r.json()) as T } : { ok: false as const, status: r.status })).catch(() => ({ ok: false as const, status: 0 }));
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
export function since(iso: string, now = Date.now()): string {
  const d = Math.max(0, Math.floor((now - Date.parse(iso)) / 864e5)), n = (x: number, unit: string) => `${x} ${unit}${x === 1 ? "" : "s"} ago`;
  return d < 1 ? "today" : d < 2 ? "yesterday" : d < 60 ? n(d, "day") : d < 730 ? n(Math.round(d / 30.4), "month") : n(Math.floor(d / 365), "year");
}
/** The newest release and whether anyone still works on it aren't in any file, so GitHub is asked, only for these questions. */
export async function fromGitHub(lib: Library, a: Answer, now = Date.now()): Promise<Answer> {
  if (!a.live) return a;
  type Release = { tag_name: string; published_at: string; html_url: string };
  const at = `https://github.com/${lib.repo}`;
  if (a.live === "release") {
    const r = await ask<Release>(`${lib.repo}/releases/latest`), link = r.ok ? { url: r.body.html_url, text: "See the release" } : { url: `${at}/releases`, text: "See its releases" };
    if (a.quotes.length) return { ...a, link, note: r.ok ? `The latest release on GitHub is ${r.body.tag_name}, ${day(r.body.published_at)}` : r.status === 404 ? "It has no releases on GitHub" : a.note ?? "GitHub didn't say which release is the latest" };
    if (r.ok) return { ...a, outcome: "found", quotes: [{ heading: null, text: `${r.body.tag_name}, released ${day(r.body.published_at)}` }], note: "From its releases on GitHub. No file in the repo says it", link };
    return { ...a, note: r.status === 404 ? "No file says it, and it has no releases on GitHub." : "No file says it, and GitHub couldn't be asked just now.", link };
  }
  const [repo, commits, release] = await Promise.all([ask<{ archived: boolean }>(lib.repo), ask<Array<{ commit: { committer: { date: string } } }>>(`${lib.repo}/commits?per_page=1`), ask<Release>(`${lib.repo}/releases/latest`)]);
  const last = commits.ok ? commits.body[0]?.commit.committer.date : undefined, link = { url: `${at}/commits`, text: "See its commits" };
  if (repo.ok && repo.body.archived) return { ...a, outcome: "found", quotes: [...a.quotes, { heading: null, text: `No. It was archived, so nobody can change it any more.${last ? ` The last commit was ${since(last, now)}.` : ""}` }], note: a.note ?? "From GitHub, just now", link };
  if (!last) return { ...a, note: "GitHub couldn't be asked just now, so look at the date of its last commit.", link };
  const age = (now - Date.parse(last)) / 864e5, says = a.quotes.length ? "" : age < 120 ? "Yes. " : age < 400 ? "Slowly. " : "It doesn't look like it. ";
  return { ...a, outcome: "found", quotes: [...a.quotes, { heading: null, text: `${says}The last commit was ${since(last, now)}${release.ok ? `, and the latest release, ${release.body.tag_name}, is from ${day(release.body.published_at)}` : ""}.` }], note: a.note ?? "From GitHub, just now", link };
}

export type Thread = { number: number; title: string; url: string; open: boolean; pull: boolean };
/** Where the docs are silent, someone may have asked. GitHub allows a visitor ten of these a minute, and wants every word to match, so a long question is tried again with fewer. */
export async function askedBefore(repo: string, question: string): Promise<Thread[]> {
  const name = new Set(repo.toLowerCase().split(/[/._-]/)), words = [...new Set(plainQuestion(question).replace(/[^\w\s.-]/g, " ").split(/\s+/).map((w) => w.replace(/^[.-]+|[.-]+$/g, "")))].filter((w) => w.length > 2 && !name.has(w.toLowerCase()) && !/^(?:how|what|why|when|where|who|does|can|the|and|for|with|this|that|are|you|use|using|used|get|its?|from|into|should|would|there|is|do|any|way|possible|have|has|not|but|want|need|make|work|works|latest|still)$/i.test(w));
  if (!words.length) return [];
  // The longest words are the rarest, near enough. They keep the order they were asked in.
  const rare = [...words].sort((a, b) => b.length - a.length), tries = [words.slice(0, 6), words.filter((w) => rare.slice(0, 3).includes(w)), words.filter((w) => rare.slice(0, 2).includes(w))].filter((t, i, all) => t.length && all.findIndex((o) => o.join() === t.join()) === i);
  for (const t of tries) {
    const found = await fetch(`https://api.github.com/search/issues?per_page=5&q=${encodeURIComponent(`repo:${repo} is:issue ${t.join(" ")}`)}`, { signal: AbortSignal.timeout(8_000) }).then((r) => (r.ok ? (r.json() as Promise<{ items: Array<{ number: number; title: string; html_url: string; state: string; pull_request?: unknown }> }>) : null)).catch(() => null);
    if (!found) return [];
    if (found.items.length) return found.items.map((i) => ({ number: i.number, title: i.title, url: i.html_url, open: i.state === "open", pull: !!i.pull_request }));
  }
  return [];
}
