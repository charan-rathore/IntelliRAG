/**
 * Facts about a project that its docs rarely state: the version, the licence,
 * what it is written in, what it depends on, which runtime it needs, how it is
 * tested and built. Each lives in a file with a known shape, so it is read
 * from there and quoted with its line. Word search over the docs can't do
 * this: asked for "the latest version", it finds the page about the updater.
 */
import type { Quote } from "./readme-asks";

export type File = { path: string; text: string };
export type Entry = { path: string; size?: number };
/** The files that say these things, and the sizes of all the others. */
export type Project = { files: File[]; tree: Entry[]; /** owner/name */ repo?: string; /** Only the top and the docs folders were listed, so nothing may be counted. */ partial?: true };
export type Fact = {
  quotes: Quote[]; path: string | null; lines: number[];
  /** Where it's from, when "quoted from the docs" would be wrong. */
  note?: string;
  /** GitHub knows the rest: the newest release, or whether anyone still works on it. */
  live?: "release" | "pulse";
};

const NOT_ITS_OWN = /(?:^|\/)(?:node_modules|bower_components|vendor(?:ed)?|(?:3rd|third)[-_]?part(?:y|ies)|external[\w-]*|extern|deps|submodules|subprojects|dist|build|out|target|testdata|fixtures?|__\w+__|tests?|prototypes?|scripts|tools|test[-_]?suite|specs?|examples?|samples?|demos?|benchmarks?|docs?|website|site|public|static|templates?)\//i;
const MANIFEST = /^(?:package\.json|pyproject\.toml|setup\.(?:py|cfg)|requirements\.txt|cargo\.toml|go\.mod|cmakelists\.txt|meson\.build|configure\.(?:ac|in)|pom\.xml|build\.gradle(?:\.kts)?|gradle\.properties|composer\.json|gemfile|mix\.exs|package\.swift|vcpkg\.json|conanfile\.(?:txt|py)|directory\.build\.props|global\.json|tox\.ini|makefile|justfile|rakefile|\.nvmrc|\.python-version|rust-toolchain(?:\.toml)?|[\w.-]+\.(?:gemspec|podspec|nimble|cabal|rockspec|csproj|fsproj)|[\w-]*version[\w-]*(?:\.(?:txt|cmake|properties|props|in|json|h))?)$/i;
export const LICENCE_FILE = /^(?:[\w-]*licen[sc]es?|copying|unlicense)(?:[.-][\w.-]*[\w-])?$/i;
const CHANGELOG = /^(?:changelog|changes|history|news|release[-_]?notes|releases?)(?:\.(?:md|rst|txt|markdown))?$/i;
const VERSION_CODE = /(?:^|\/)(?:_?version|__version__|__about__|__init__)\.(?:py|rb)$|(?:^|\/)version\.(?:go|h|hpp|ts|js|cmake|props)$/i;
const base = (p: string) => p.slice(p.lastIndexOf("/") + 1), deep = (p: string) => p.split("/").length - 1;

/** Which files to fetch for this: a couple of dozen small ones, the top level first. */
export function projectFiles(tree: Entry[]): string[] {
  const own = tree.filter((f) => (f.size ?? 1) > 0 && (f.size ?? 0) < 600_000), top = own.filter((f) => !deep(f.path));
  const root = top.filter((f) => MANIFEST.test(f.path) || LICENCE_FILE.test(f.path) || CHANGELOG.test(f.path));
  const near = (is: RegExp, depth: number, most: number) => own.filter((f) => deep(f.path) && deep(f.path) <= depth && is.test(f.path) && !NOT_ITS_OWN.test(`${f.path.slice(0, f.path.lastIndexOf("/"))}/`))
    .sort((a, b) => deep(a.path) - deep(b.path) || a.path.length - b.path.length).slice(0, most);
  const ci = own.filter((f) => /^\.github\/workflows\/[^/]+\.ya?ml$/.test(f.path) || /^(?:\.travis\.yml|\.gitlab-ci\.yml|\.circleci\/config\.yml|appveyor\.yml)$/.test(f.path))
    .sort((a, b) => +/(?:codeql|label|stale|release|publish|docs|spell|bench|issue|lint)/i.test(a.path) - +/(?:codeql|label|stale|release|publish|docs|spell|bench|issue|lint)/i.test(b.path) || a.path.length - b.path.length).slice(0, 6);
  // A manifest below the top matters when the top has none of its own ("src/", "libs/core/"), and for .NET, which keeps them there.
  const builds = root.some((f) => MANIFEST.test(f.path) && !/^(?:makefile|\.nvmrc|global\.json|tox\.ini|justfile|gemfile|[\w-]*version[\w-]*.*)$/i.test(f.path));
  const nested = near(/(?:^|\/)(?:package\.json|pyproject\.toml|setup\.py|cargo\.toml|go\.mod|cmakelists\.txt|pom\.xml|composer\.json|build\.gradle(?:\.kts)?|[\w.-]+\.(?:gemspec|podspec))$/i, 2, builds ? 0 : 4);
  // What the pull request form asks for is often the only place a rule is written down.
  const form = own.filter((f) => /^(?:\.github\/|docs\/)?pull_request_template(?:\.\w+)?$|^\.github\/pull_request_template\/[^/]+\.md$/i.test(f.path)).slice(0, 2);
  return [...new Set([...root, ...form, ...near(VERSION_CODE, 4, 4), ...near(/\.(?:cs|fs)proj$|(?:^|\/)Directory\.Build\.props$/i, 4, 4), ...nested, ...ci].map((f) => f.path))].slice(0, 40);
}

const LANGS: Record<string, string> = { py: "Python", pyx: "Cython", ts: "TypeScript", tsx: "TypeScript", mts: "TypeScript", js: "JavaScript", jsx: "JavaScript", mjs: "JavaScript", cjs: "JavaScript", go: "Go", rs: "Rust", c: "C", cc: "C++", cpp: "C++", cxx: "C++", hpp: "C++", hh: "C++", java: "Java", kt: "Kotlin", kts: "Kotlin", rb: "Ruby", php: "PHP", cs: "C#", fs: "F#", swift: "Swift", m: "Objective-C", mm: "Objective-C++", ex: "Elixir", exs: "Elixir", erl: "Erlang", hs: "Haskell", ml: "OCaml", scala: "Scala", clj: "Clojure", lua: "Lua", sh: "Shell", bash: "Shell", zsh: "Shell", fish: "Shell", pl: "Perl", r: "R", jl: "Julia", dart: "Dart", zig: "Zig", nim: "Nim", vue: "Vue", svelte: "Svelte", sc: "SuperCollider", scd: "SuperCollider", css: "CSS", scss: "CSS", html: "HTML", ps1: "PowerShell", cu: "CUDA", metal: "Metal", sol: "Solidity" };
/** What a repo is written in when it holds hardly any code: a website, or a set of notebooks. */
const PAGES = new Set(["HTML", "CSS"]), NOTEBOOK = "Jupyter Notebook";
/** Share of the code by language, from file sizes. Bundled libraries and generated files don't count, and markup only when there is little else. */
export function languages(tree: Entry[]): { shares: Array<{ name: string; share: number }>; files: number } {
  // Qt keeps its translations in ".ts" files, which aren't TypeScript.
  const qt = tree.some((f) => /\.(?:qrc|ui|qml|pro)$/.test(f.path)), words = /(?:^|\/)(?:translations?|ts|i18n|lang(?:uages?)?|locales?)\/(?:.*\/)?[^/]*\.ts$|[_-][a-z]{2,3}(?:[_-][A-Z]{2})?\.ts$/;
  const count = (skip: RegExp) => {
    const by = new Map<string, number>(), pages = new Map<string, number>(), notebooks: number[] = []; let headers = 0, files = 0, marked = 0;
    for (const f of tree) {
      const ext = /\.(\w+)$/.exec(f.path)?.[1]?.toLowerCase() ?? "";
      if ((qt && words.test(f.path)) || skip.test(f.path) || /\.min\.|\.d\.ts$|\bgenerated\b|lock\./i.test(f.path)) continue;
      // A notebook keeps its pictures inside, so its size says little about how much was written.
      if (ext === "ipynb") { notebooks.push(f.size ?? 0); continue; }
      if ((f.size ?? 0) > 1_000_000) continue;
      if (ext === "h") { headers += f.size ?? 0; files++; continue; }
      const name = LANGS[ext]; if (!name) continue;
      if (PAGES.has(name)) { marked++; pages.set(name, (pages.get(name) ?? 0) + (f.size ?? 0)); continue; }
      files++; by.set(name, (by.get(name) ?? 0) + (f.size ?? 0));
    }
    // ".h" is whichever of its family the repo is written in.
    if (headers) { const family = ["C++", "C", "Objective-C", "Objective-C++"].sort((a, b) => (by.get(b) ?? 0) - (by.get(a) ?? 0))[0]!; by.set(by.get(family) ? family : "C", (by.get(family) ?? 0) + headers); }
    const sum = (m: Map<string, number>) => [...m.values()].reduce((a, b) => a + b, 0), code = sum(by), written = files;
    // A website with a small script is a website. A program with a report page is a program.
    if (marked && code < (code + sum(pages)) * 0.2 && !notebooks.length) { files += marked; for (const [name, n] of pages) by.set(name, n); }
    else if (!files && notebooks.length) { files = notebooks.length; by.set(NOTEBOOK, notebooks.reduce((a, b) => a + b, 0)); }
    const all = sum(by);
    return { shares: all ? [...by].map(([name, n]) => ({ name, share: n / all })).sort((a, b) => b.share - a.share) : [], files, written };
  };
  // Tests carry other people's code and data. They only speak for a repo that is nothing else.
  const own = count(NOT_ITS_OWN);
  const { shares, files } = own.written ? own : count(/(?:^|\/)(?:node_modules|vendor(?:ed)?)\//i);
  return { shares, files };
}

const HOME: Record<string, RegExp> = { Python: /^(?:pyproject\.toml|setup\.(?:py|cfg)|requirements\.txt)$/i, TypeScript: /^package\.json$/i, JavaScript: /^package\.json$/i, Vue: /^package\.json$/i, Svelte: /^package\.json$/i, Go: /^go\.mod$/i, Rust: /^cargo\.toml$/i, "C++": /^(?:cmakelists\.txt|meson\.build|configure\.\w+|conanfile.*|vcpkg\.json)$/i, C: /^(?:cmakelists\.txt|meson\.build|configure\.\w+)$/i, Java: /^(?:pom\.xml|build\.gradle(?:\.kts)?|gradle\.properties)$/i, Kotlin: /^(?:build\.gradle(?:\.kts)?|gradle\.properties|pom\.xml)$/i, Ruby: /\.gemspec$/i, PHP: /^composer\.json$/i, "C#": /\.csproj$|^directory\.build\.props$/i, "F#": /\.fsproj$/i, Swift: /\.podspec$|^package\.swift$/i, Elixir: /^mix\.exs$/i };
/** A folder's own manifest speaks for the repo when it holds the main code, not one app of several. */
const speaks = (p: Project, f: File) => !deep(f.path) || !/(?:package|composer)\.json$|(?:pyproject|cargo)\.toml$|go\.mod$|pom\.xml$|setup\.py$|cmakelists\.txt$|build\.gradle(?:\.kts)?$/i.test(f.path) || /^(?:src|lib|core|code|source|python|js)\//i.test(f.path) || (!!p.repo && f.path.toLowerCase().includes(p.repo.split("/")[1]!.toLowerCase().replace(/[-_.]?(?:js|py|rs|go)$/, "")));
/** Top level before deeper, and the manifest of the language it's written in before a helper's. */
function inOrder(p: Project): File[] {
  const main = languages(p.tree).shares.slice(0, 1).map((s) => HOME[s.name]).filter((r): r is RegExp => !!r), worth = (f: File) => deep(f.path) * 2 - +main.some((r) => r.test(base(f.path)));
  return p.files.filter((f) => speaks(p, f)).sort((a, b) => worth(a) - worth(b));
}
const at = (text: string, index: number) => text.slice(0, index).split("\n").length;
const lineAt = (text: string, n: number) => text.split("\n")[n - 1]!.trim();
const quote = (text: string): Quote => ({ heading: null, text });

const NUMBER = String.raw`v?\d+(?:\.\d+)+(?:[-+.]?[a-z][\w.-]*)?`;
/** Where each kind of file keeps the project's own version. Not a dependency's, a schema's or a tool's. */
const VERSIONED: Array<[RegExp, RegExp]> = [
  [/^package\.json$|^composer\.json$/i, new RegExp(`^(?: {1,4}|\\t)"version"\\s*:\\s*"(${NUMBER})"`, "m")],
  [/^pyproject\.toml$/i, new RegExp(`^\\[(?:project|tool\\.poetry)\\][^[]*?^version\\s*=\\s*["'](${NUMBER})["']`, "m")],
  [/^setup\.(?:py|cfg)$/i, new RegExp(`^\\s*version\\s*=\\s*["']?(${NUMBER})["']?`, "m")],
  [/^cargo\.toml$/i, new RegExp(`^\\[(?:workspace\\.)?package\\](?:(?!^\\[)[\\s\\S])*?^version\\s*=\\s*"(${NUMBER})"`, "m")],
  [/^cmakelists\.txt$/i, new RegExp(`^\\s*project\\s*\\([^)]*?\\bVERSION\\s+"?(${NUMBER})`, "im")],
  [/^meson\.build$/i, new RegExp(`^project\\s*\\([^)]*?\\bversion\\s*:\\s*'(${NUMBER})'`, "m")],
  [/^configure\.(?:ac|in)$/i, new RegExp(`AC_INIT\\s*\\([^,]+,\\s*\\[?\\s*(${NUMBER})`)],
  [/^gradle\.properties$/i, new RegExp(`^\\s*(?:version|versionName|VERSION_NAME|pluginVersion|projectVersion|modVersion|mod_version|libVersion)\\s*[=:]\\s*(${NUMBER})`, "m")],
  [/^build\.gradle(?:\.kts)?$/i, new RegExp(`^\\s*(?:project\\.)?version(?:Name)?\\s*=?\\s*["'](${NUMBER})["']`, "m")],
  [/\.gemspec$|\.podspec$/i, new RegExp(`\\.version\\s*=\\s*["'](${NUMBER})["']`)],
  [/\.(?:nimble|cabal|rockspec)$/i, new RegExp(`^version\\s*[:=]\\s*["']?(${NUMBER})`, "im")],
  [/^mix\.exs$/i, new RegExp(`(?:@version\\s+|\\bversion:\\s*)"(${NUMBER})"`)],
  [/^directory\.build\.props$|\.(?:cs|fs)proj$/i, new RegExp(`<(?:Package|Assembly)?Version(?:Prefix)?>\\s*(${NUMBER})\\s*<`)],
  [/^(?:_?version|__version__|__about__|__init__)\.py$/i, new RegExp(`^_*version_*\\s*(?::\\s*\\w+\\s*)?=\\s*["'](${NUMBER})["']`, "im")],
  [/^version\.rb$/i, new RegExp(`\\bVERSION\\s*=\\s*["'](${NUMBER})["']`)],
  [/^version\.(?:go|ts|js|h|hpp)$/i, new RegExp(`\\bversion\\w*\\b\\W{1,12}(${NUMBER})`, "i")],
  [/^[\w-]*version[\w-]*(?:\.(?:txt|cmake|properties|props|in|json))?$/i, new RegExp(`^(?:[\\w."' ]*(?:version|[=:])[\\w."' ]*[=: ]\\s*)?["']?(${NUMBER})["']?`, "im")],
];
/** A number a release script fills in later says nothing. */
const PLACEHOLDER = /^v?0\.0\.0/;
function versionOf(p: Project): { path: string; lines: number[]; quotes: Quote[]; version: string } | null {
  for (const f of inOrder(p)) {
    const name = base(f.path);
    if (/^pom\.xml$/i.test(name)) {
      const own = f.text.replace(/<parent>[\s\S]*?<\/parent>|<(dependencies|build|properties|profiles|dependencyManagement)>[\s\S]*?<\/\1>/g, (x) => x.replace(/[^\n]/g, " ")), m = /<version>\s*([^<$\s]+)\s*<\/version>/.exec(own);
      if (m) { const n = at(own, m.index); return { path: f.path, lines: [n], quotes: [quote(lineAt(f.text, n))], version: m[1]! }; }
      continue;
    }
    // set(APP_VERSION_MAJOR 3) and its neighbours: the number is on three lines.
    const parts = /version|cmakelists/i.test(name) ? [...f.text.matchAll(/^.*\b\w*VERSION_?(MAJOR|MINOR|PATCH|TWEAK)\b[\s"=:]+"?([\w.-]+)"?.*$/gim)].slice(0, 4) : [];
    if (parts.length > 1 && /MAJOR/i.test(parts[0]![1]!) && /^\d+$/.test(parts[0]![2]!)) return { path: f.path, lines: parts.map((m) => at(f.text, m.index)), quotes: parts.map((m) => quote(m[0].trim())), version: parts.filter((m) => !/TWEAK/i.test(m[1]!)).map((m) => m[2]).join(".") + (parts.find((m) => /TWEAK/i.test(m[1]!))?.[2] ?? "") };
    const m = VERSIONED.find(([file]) => file.test(name))?.[1].exec(f.text);
    if (!m || PLACEHOLDER.test(m[1]!)) continue;
    const n = at(f.text, m.index + m[0].lastIndexOf(m[1]!));
    return { path: f.path, lines: [n], quotes: [quote(lineAt(f.text, n))], version: m[1]! };
  }
  return null;
}
const log = (p: Project) => p.files.filter((f) => !deep(f.path) && CHANGELOG.test(f.path)).sort((a, b) => +/release/i.test(a.path) - +/release/i.test(b.path) || +/\.txt$/i.test(a.path) - +/\.txt$/i.test(b.path))[0];
/** The heading of one release in a changelog, or of the newest that has a number. */
function entryIn(f: File, version?: string): number | null {
  const lines = f.text.split("\n"), wants = version ? new RegExp(`(?<![\\d.])${version.replace(/^v/i, "").replace(/\./g, "\\.")}(?![\\d]|\\.\\d)`) : new RegExp(NUMBER, "i");
  const titled = lines.findIndex((l, i) => wants.test(l) && l.length < 160 && (/^\s*(?:#{1,4}|<h\d)/.test(l) || /^[=\-~]{3,}\s*$/.test(lines[i + 1] ?? "") || /^\W{0,4}(?:version |release )?v?\d+\.\d+\S*\W*(?:$|\s\W?\d)/i.test(l)));
  return titled < 0 ? null : titled + 1;
}

const LICENCES: Array<[string, RegExp]> = [
  ["Eclipse Public License", /Eclipse Public License/i], ["European Union Public Licence", /European Union Public Licen[cs]e/i], ["CDDL", /Common Development and Distribution License/i], ["Creative Commons", /Creative Commons|CC0 1\.0/i], ["Server Side Public License", /Server Side Public License/i], ["Elastic License", /Elastic License/i], ["zlib License", /zlib License|origin of this software must not be misrepresented/i], ["Artistic License", /Artistic License/i], ["PostgreSQL License", /PostgreSQL License/i], ["SIL Open Font License", /SIL Open Font License/i], ["Functional Source License", /Functional Source License/i], ["PolyForm", /PolyForm \w+ License/i], ["WTFPL", /DO WHAT THE FUCK YOU WANT/i],
  ["GNU AGPL v3", /GNU\s+AFFERO\s+GENERAL\s+PUBLIC\s+LICENSE/i], ["GNU LGPL", /GNU\s+LESSER\s+GENERAL\s+PUBLIC\s+LICENSE/i], ["GNU GPL v2", /GNU GENERAL PUBLIC LICENSE\s+Version 2/i], ["GNU GPL v3", /GNU GENERAL PUBLIC LICENSE/i],
  ["Apache License 2.0", /Apache License/i], ["Mozilla Public License 2.0", /Mozilla Public License/i], ["Boost Software License", /Boost Software License/i], ["Business Source License", /Business Source License/i], ["the Unlicense (public domain)", /This is free and unencumbered software/i], ["ISC License", /ISC License|Permission to use, copy, modify, and\/?(?:or)? distribute this software/i],
  ["MIT License", /MIT License|Permission is hereby granted, free of charge/i], ["BSD 3-Clause License", /BSD 3-Clause|Neither the name/i], ["BSD 2-Clause License", /BSD 2-Clause|Redistribution and use in source and binary forms/i],
];
function licenceOf(p: Project): Fact | null {
  // Licences name each other ("or the GNU General Public License"), so the one that opens the file is the one it is.
  const read = p.files.filter((x) => !deep(x.path) && LICENCE_FILE.test(x.path)).sort((a, b) => a.path.length - b.path.length).flatMap((f) => { const hit = LICENCES.map(([name, is]) => ({ name, m: is.exec(f.text.slice(0, 6000)) })).filter((x) => x.m).sort((a, b) => a.m!.index - b.m!.index)[0]; return hit ? [{ f, name: hit.name, n: at(f.text, hit.m!.index) }] : []; });
  const first = read[0]; if (!first) return null;
  // Rust projects often offer two and let you choose.
  const other = read.find((x) => x.name !== first.name);
  return { quotes: [quote(lineAt(first.f.text, first.n))], path: first.f.path, lines: [first.n], note: other ? `${first.name}, and there's also the ${other.name.replace(/^the /, "")} in ${other.f.path}` : first.name };
}

/** The lines of a manifest that name what the project needs to run. */
function needs(f: File): { lines: number[]; none?: true } | null {
  const all = f.text.split("\n"), name = base(f.path);
  const block = (open: RegExp, close: RegExp, keep: RegExp): { lines: number[]; none?: true } | null => {
    const start = all.findIndex((l) => open.test(l)); if (start < 0) return null;
    const out: number[] = [];
    if (/\{\s*\}|\[\s*\]/.test(all[start]!)) return { lines: [start + 1], none: true };
    for (let i = start; i < all.length; i++) { if (i > start && close.test(all[i]!)) break; if (keep.test(i === start ? all[i]!.replace(open, "") : all[i]!)) out.push(i + 1); }
    return out.length ? { lines: out } : null;
  };
  // A workspace lists its own parts too.
  const outside = (r: { lines: number[]; none?: true } | null) => { const kept = r?.lines.filter((n) => !/\bpath\s*=/.test(all[n - 1]!)) ?? []; return kept.length ? { lines: kept } : null; };
  const each = (is: RegExp) => { const out = all.flatMap((l, i) => (is.test(l) ? [i + 1] : [])); return out.length ? { lines: out } : null; };
  if (/^package\.json$/i.test(name)) return block(/^\s*"dependencies"\s*:\s*/, /^\s*\}/, /"[^"]+"\s*:\s*"/);
  if (/^composer\.json$/i.test(name)) return block(/^\s*"require"\s*:\s*/, /^\s*\}/, /"[^"]+"\s*:\s*"/);
  if (/^vcpkg\.json$/i.test(name)) return block(/^\s*"dependencies"\s*:\s*/, /^\s*\],?\s*$/, /"/);
  if (/^cargo\.toml$/i.test(name)) return outside(block(/^\[dependencies\]\s*$/, /^\[/, /^[\w-]+(?:\.\w+)*\s*=/)) ?? outside(block(/^\[workspace\.dependencies\]\s*$/, /^\[/, /^[\w-]+(?:\.\w+)*\s*=/));
  if (/^pyproject\.toml$/i.test(name)) return block(/^dependencies\s*=\s*/, /^\s*\]/, /["'][\w.-]+/) ?? block(/^\[tool\.poetry\.dependencies\]\s*$/, /^\[/, /^[\w-]+\s*=/);
  if (/^setup\.py$/i.test(name)) return block(/\binstall_requires\s*=\s*/, /\]/, /["'][\w.-]+/);
  if (/^setup\.cfg$/i.test(name)) return block(/^install_requires\s*=\s*/, /^\S/, /[\w.-]+/);
  if (/^requirements\.txt$/i.test(name)) return each(/^[A-Za-z][\w.[\]-]*\s*(?:[=<>~!;@].*)?$/);
  if (/^go\.mod$/i.test(name)) { const direct = all.flatMap((l, i) => (/^(?:\t|require )\s*[\w.-]+\.\w+\/\S+ v\S+/.test(l) && !/\/\/ indirect/.test(l) ? [i + 1] : [])); return direct.length ? { lines: direct } : { lines: [all.findIndex((l) => /^module /.test(l)) + 1 || 1], none: true }; }
  if (/\.gemspec$/i.test(name)) return each(/\.add_(?:runtime_)?dependency\b/);
  if (/\.podspec$/i.test(name)) return each(/\.dependency\b/);
  if (/\.(?:cs|fs)proj$/i.test(name)) return each(/<PackageReference\b(?!.*(?:PrivateAssets|Analyzer|SourceLink))/);
  if (/^build\.gradle/i.test(name)) return each(/^\s*(?:implementation|api|compile)\b[\s(]/);
  if (/^package\.swift$/i.test(name)) return each(/\.package\s*\((?:name|url)/);
  if (/^mix\.exs$/i.test(name)) return each(/^\s*\{:\w+,\s*"/);
  if (/^pom\.xml$/i.test(name)) { const from = all.findIndex((l) => /^\s{0,6}<dependencies>/.test(l)); return from < 0 ? null : { lines: all.flatMap((l, i) => (i > from && /<artifactId>/.test(l) ? [i + 1] : [])) }; }
  if (/^cmakelists\.txt$/i.test(name)) return each(/^\s*(?:find_package|pkg_check_modules|FetchContent_Declare)\s*\(/i);
  return null;
}
function dependenciesOf(p: Project): Fact | null {
  for (const f of inOrder(p)) {
    const n = needs(f); if (!n?.lines.length) continue;
    const said = n.lines.slice(0, 8).map((l) => quote(lineAt(f.text, l).replace(/,$/, "")));
    return n.none ? { quotes: said, path: f.path, lines: n.lines, note: `None. ${base(f.path)} lists no dependencies.` }
      : { quotes: said, path: f.path, lines: n.lines.slice(0, 8), ...(n.lines.length > 8 ? { note: `The first 8 of ${n.lines.length} in ${f.path}` } : {}) };
  }
  return null;
}

const RUNTIMES: Array<[RegExp, Array<[RegExp, RegExp]>]> = [
  [/\bnode(?:\.?js)?\b/i, [[/^package\.json$/i, /^\s*"node"\s*:\s*"[^"]+"/m], [/^\.nvmrc$/i, /^v?\d+.*$/m]]],
  [/\bpython3?\b/i, [[/^pyproject\.toml$/i, /^(?:requires-python|python)\s*=.*$/m], [/^setup\.(?:py|cfg)$/i, /^.*python_requires.*$/m], [/^setup\.(?:py|cfg)$/i, /^.*Programming Language :: Python :: \d\.\d+.*$/m], [/^\.python-version$/i, /^\d.*$/m], [/^tox\.ini$/i, /^envlist\s*=.*$/m]]],
  [/\bruby\b/i, [[/\.gemspec$/i, /^.*required_ruby_version.*$/m]]],
  [/\bphp\b/i, [[/^composer\.json$/i, /^\s*"php(?:-64bit)?"\s*:\s*"[^"]+"/m]]],
  [/\b(?:go|golang)\b/i, [[/^go\.mod$/i, /^go \d.*$/m]]],
  [/\brust(?:c)?\b|\bmsrv\b/i, [[/^cargo\.toml$/i, /^rust-version\s*=.*$/m], [/^rust-toolchain/i, /^channel\s*=.*$/m]]],
  [/\b(?:java|jdk|jvm)\b/i, [[/^pom\.xml$/i, /^.*<(?:maven\.compiler\.(?:release|source|target)|java\.version|release|source)>[^<]+<.*$/m], [/^build\.gradle/i, /^.*(?:sourceCompatibility|JavaLanguageVersion\.of|jvmTarget|jvmToolchain).*$/m], [/^gradle\.properties$/i, /^.*(?:java|jvm)\w*\s*=.*$/im]]],
  [/\bswift\b/i, [[/^package\.swift$/i, /^\/\/\s*swift-tools-version.*$/m], [/\.podspec$/i, /^.*swift_versions?.*$/m]]],
  [/(?:\.net|dotnet)\b/i, [[/\.(?:cs|fs)proj$|^directory\.build\.props$/i, /^.*<TargetFrameworks?\b[^>]*>[^<]+<.*$/m], [/^global\.json$/i, /^.*"version".*$/m]]],
  [/\bc\+\+|\bcpp\b/i, [[/^cmakelists\.txt$/i, /^.*CMAKE_CXX_STANDARD\s+\d+.*$/im], [/^meson\.build$/i, /^.*cpp_std=.*$/m]]],
  [/\belixir\b/i, [[/^mix\.exs$/i, /^\s*elixir:.*$/m]]],
];
function runtimeOf(p: Project, question: string): Fact | null {
  const asked = RUNTIMES.filter(([is]) => is.test(question));
  for (const [, places] of asked) for (const [file, line] of places) for (const f of inOrder(p)) {
    const m = file.test(base(f.path)) ? line.exec(f.text) : null; if (!m) continue;
    const n = at(f.text, m.index + (/^\s*/.exec(m[0])![0].length));
    // One line per supported version is the whole answer, not the first of them.
    const more = /Programming Language/.test(m[0]) ? f.text.split("\n").flatMap((l, i) => (/Programming Language :: Python :: \d\.\d+/.test(l) ? [i + 1] : [])) : [n];
    return { quotes: more.map((l) => quote(lineAt(f.text, l).replace(/,$/, ""))), path: f.path, lines: more };
  }
  return null;
}

const TESTS = /(?:^|[\s;&|(])((?:[A-Z_]+=\S+\s+)*(?:(?:uv run|poetry run|pipenv run|hatch run|bundle exec|python3? -m|npx|vendor\/bin\/|php|\.\/)\s*)*(?:pytest(?=\s*$|\s+[-."']|\s+\S*[/.:])|tox\b|nox\b|unittest|npm (?:run )?test|npm t\b|pnpm (?:run )?test|yarn (?:run )?test|bun (?:run )?test|cargo (?:nextest run|test)|go test|gradlew? (?::?\w+[: ])*(?:test|check)|mvnw? .*\b(?:test|verify)|dotnet test|rake (?:test|spec)|rspec|composer (?:run )?test|phpunit|ctest|meson test|mix test|swift test|xcodebuild .*\btest|busted|bats|make (?:\w+-)?(?:test|check)|just test)(?![\w-]*:)(?:[ \t][^\n]*)?)/;
export const BUILDS = /(?:^|[\s;&|(])((?:[A-Z_]+=\S+\s+)*(?:(?:uv|poetry|python3? -m|\.\/)\s*)?(?:cmake\b(?! --version)|cargo build|go build|npm run build|pnpm (?:run )?build|yarn (?:run )?build|gradlew? (?:\w+ )*(?:build|assemble\w*|buildPlugin)|mvnw? .*\b(?:package|install)|dotnet build|meson (?:setup|compile)|ninja\b|bazel build|configure\b|swift build|msbuild|python setup\.py|gem build|make(?=(?: +-(?!C (?:docs?|website|site)\b)\S+(?: [\w./$()][\w./$()-]*)??)*(?: +[A-Z_]+=\S+)*(?: *$| *[|&;>\\]| +(?:all|build(?!\S*(?:image|docs?))|compile|binar|dist\b|bin\b|world\b)))\b)[^\n]*)/;
const COMPILED = /^(?:Go|Rust|C|C\+\+|Java|Kotlin|C#|Swift|Zig|Haskell|OCaml)$/;
/** A command the project itself runs: a named script, a Makefile target, or a step of its CI. */
function commandOf(p: Project, what: "test" | "build"): Fact | null {
  const is = what === "test" ? TESTS : BUILDS, found: Array<{ f: File; line: number; text: string; worth: number; note: string }> = [];
  for (const f of inOrder(p)) {
    const name = base(f.path), lines = f.text.split("\n");
    if (/^package\.json$/i.test(name) && !deep(f.path)) {
      const from = lines.findIndex((l) => /^\s*"scripts"\s*:/.test(l)), n = from < 0 ? -1 : lines.findIndex((l, i) => i > from && new RegExp(`^\\s*"${what}"\\s*:`).test(l));
      if (n > 0 && !/no test specified/.test(lines[n]!)) found.push({ f, line: n + 1, text: `npm ${what === "test" ? "test" : "run build"}`, worth: 5, note: `The "${what}" script in ${f.path}` });
    } else if (/^(?:makefile|justfile)$/i.test(name) && !deep(f.path)) {
      const n = lines.findIndex((l) => (what === "test" ? /^(?:tests?(?:-unit|-all)?|unit-?tests?|check(?:-unit|-all)?)\s*:(?!=)/ : /^(?:build|compile)\s*:(?!=)/).test(l));
      if (n >= 0) found.push({ f, line: n + 1, text: `${/^just/i.test(name) ? "just" : "make"} ${/^[\w-]+/.exec(lines[n]!)![0]}`, worth: 3, note: `The "${/^[\w-]+/.exec(lines[n]!)![0]}" target in ${f.path}` });
      // Make's own convention for "build everything", unless it only cleans or there is nothing to compile.
      const every = what === "build" && n < 0 && COMPILED.test(languages(p.tree).shares[0]?.name ?? "") ? lines.findIndex((l) => /^all\s*:(?!=)(?!\s*clean\s*$)/.test(l)) : -1;
      if (every >= 0) found.push({ f, line: every + 1, text: `${/^just/i.test(name) ? "just" : "make"} all`, worth: 2.5, note: `The "all" target in ${f.path}` });
    } else if (/\.ya?ml$/i.test(name)) {
      if (/(?:pages|docs?|website|site)\.ya?ml$/i.test(name)) continue;
      lines.forEach((l, i) => {
        // A value set for later isn't a step, and one full of CI's own variables can't be pasted into a terminal.
        if (/^\s*[A-Z][A-Z0-9_]+\s*:/.test(l) || l.includes("${{")) return;
        if (/^\s*(?:-\s*)?(?:name|uses|if|id|key|path|description|on|#)\b\s*:?|^\s*#|\becho\b|apt(?:-get)? |brew |--version|pip3? install|\binstall\b(?!.*(?:test|package))/i.test(l) && !/^\s*-?\s*run:/.test(l)) return;
        if (/\b(?:pip3? install|apt(?:-get)?|brew|npm (?:i|ci|install)|composer install|bundle install)\b/.test(l) && !is.test(l.replace(/^.*?&&/, ""))) return;
        const cmd = is.exec(l.replace(/^\s*-?\s*(?:run:\s*[|>]?-?|script:|-)\s*/, " "))?.[1]?.trim().replace(/["']$/, "");
        if (cmd && cmd.length < 140) found.push({ f, line: i + 1, text: cmd, worth: 2 - (/ (?:-p|--package|--filter|-R) /.test(cmd) ? 1 : 0) - (/^(?:ninja|make)$/.test(cmd) ? 1 : 0) - (/\$[A-Z_{]|\\$|\|\|/.test(cmd) ? 2 : 0) - cmd.length / 90 - +/fuzz|bench|lint|docs|coverage|miri|valgrind/i.test(cmd + f.path), note: "What the project's own CI runs" });
      });
    } else if (what === "build" && !deep(f.path) && (/^cargo\.toml$/i.test(name) || (/^go\.mod$/i.test(name) && p.tree.some((t) => /^(?:main\.go|cmd\/.+\.go)$/.test(t.path))))) {
      found.push({ f, line: 1, text: /cargo/i.test(name) ? "cargo build" : "go build ./...", worth: -1, note: `The usual command for a project with a ${name}. The repo doesn't spell it out` });
    } else if (what === "test" && /^cargo\.toml$|^go\.mod$|^tox\.ini$|^mix\.exs$|^package\.swift$/i.test(name) && !deep(f.path)) {
      const say = /cargo/i.test(name) ? "cargo test" : /go\.mod/i.test(name) ? "go test ./..." : /tox/i.test(name) ? "tox" : /mix/i.test(name) ? "mix test" : "swift test";
      found.push({ f, line: 1, text: say, worth: -1, note: `The usual command for a project with a ${name}. The repo doesn't spell it out` });
    }
  }
  const best = found.sort((a, b) => b.worth - a.worth)[0];
  return best ? { quotes: [quote(best.text)], path: best.f.path, lines: [best.line], note: best.note } : null;
}
export const testCommand = (p: Project) => commandOf(p, "test");
const IT = String.raw`(?:it|this|that|(?:this|the|your) (?:repo|repository|project|library|lib|package|tool|app|code|codebase|module|framework|plugin|extension|gem|crate|software|thing))`;
const asksFor = (name: string) => {
  const me = `(?:${IT}|${name.replace(/[^\w]/g, "\\$&")})`, any = (...r: string[]) => new RegExp(r.map((x) => x.replace(/ME/g, me)).join("|"), "i");
  return {
    version: any(String.raw`^(?:(?:so )?what(?:'?s| is| are)?|which|show|get|find|current|latest|newest|the)?\s*(?:is )?(?:the |its |your )?(?:latest|current|newest|most recent|stable|last)?\s*(?:stable )?(?:version|release)(?: number)?(?: (?:of|for|is) ME| is (?:it|this|ME)(?: (?:at|on))?| now| right now| today| available| out)*\s*$`, String.raw`^what version (?:is|are) (?:ME|we)(?: (?:at|on))?$`, String.raw`^(?:when was|when's|when is) the (?:last|latest|newest) (?:release|version).*$`),
    licence: any(String.raw`^(?:what|which)(?:'?s| is)? (?:the |its |kind of |type of )*licen[sc]e(?: (?:is|does|for|of|under)\b.*)?$`, String.raw`^(?:what|which) licen[sc]e\b.*$`, String.raw`^licen[sc]e$`, String.raw`^(?:is|are) ME (?:free|open[- ]?source|gpl|mit)\b.*$`, String.raw`^can i (?:use|sell|fork|modify) ME (?:commercially|for free|at work|in (?:a |my )?(?:commercial|closed|paid|proprietary)\b.*|.*\bcommercial\w*.*)$`),
    language: any(String.raw`^(?:what|which)(?: programming| coding)? languages? (?:is|are|was|does|do|did)\b.*\b(?:written|built|made|coded|developed|use[ds]?|using|in)\b.*$`, String.raw`^what(?:'?s| is) ME (?:written|built|made|coded) (?:in|with)$`, String.raw`^(?:what|which) (?:tech ?stack|stack) .*$`, String.raw`^what(?:'?s| is) the (?:tech ?stack|stack|language)$`),
    needs: any(String.raw`^(?:what|which)(?:'?s| is| are)? (?:the |its |all )*(?:dependenc(?:y|ies)|deps|requirements|libraries)(?: (?:does|do|of|for|it|ME|use[ds]?|needs?|have|has)\b.*)?$`, String.raw`^what does ME (?:depend on|rely on)$`, String.raw`^does ME have (?:any |runtime |external )*(?:dependencies|deps)$`, String.raw`^(?:list |show )?(?:the )?(?:dependencies|deps)$`, String.raw`^(?:is ME |any )?(?:zero|no) (?:dependenc(?:y|ies)|deps)\b.*$`),
    runtime: any(String.raw`\b(?:what|which|minimum|min|lowest|oldest|supported)\b.*\bversions?\b`, String.raw`\bversions?\b.*\b(?:do i need|is (?:needed|required|supported)|does ME (?:need|require|support)|are supported)\b`, String.raw`^(?:does|do|can|will|is) ME (?:support|work (?:on|with)|run (?:on|with)|compatible with|require|need)\b.*\d.*$`),
    changes: any(String.raw`\b(?:changelog|change ?log|release notes)\b`, String.raw`^what(?:'?s| is| has|'?s been)? (?:new|changed)\b.*(?:\d|version|release|latest|recent|$)`),
    alive: any(String.raw`^\W*(?:is|are) (?:there )?(?:still )?(?:ME|(?:the )?development|(?:the )?(?:\w+ )?(?:project|repo|repository|library|plugin|package))\b[\w ]{0,20}?\b(?:still |actively |being )*(?:maintained|abandoned|dead|alive|active|deprecated|unmaintained|discontinued|developed|supported|archived)\b(?: (?:any ?more|now|still|or (?:dead|abandoned)|on (?:this|it)|here))*(?:[?.].*)?$`, String.raw`^(?:is|are) (?:this|the) (?:project|repo|repository|plugin|library) (?:still )?(?:maintained|alive|active|dead).*$`, String.raw`\b(?:who maintains|no longer maintained|project dead|development dead)\b`),
    build: any(String.raw`^how (?:do|can|should|would) (?:i|we|you|one) (?:build|compile)(?: ME| from source| locally| the (?:source|code|project)| myself| on (?:windows|linux|mac(?:os)?))*$`, String.raw`^(?:build(?:ing)?|compil(?:e|ing))(?: ME)? from source$`, String.raw`^how to (?:build|compile)(?: ME| from source| locally)*$`),
  };
};
const cachedAsks = new Map<string, ReturnType<typeof asksFor>>();
export type Asks = keyof ReturnType<typeof asksFor>;
/** Which of these a question is, if it's one. Asked about the project, not about something in it. */
export function factAsked(question: string, repo: string): Asks | null {
  const name = repo.split("/")[1]!, is = cachedAsks.get(name) ?? cachedAsks.set(name, asksFor(name)).get(name)!, q = question.replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, " ").trim().replace(/[\s?.!\uff1f]+$/, "").replace(/\bwhats\b/i, "what's");
  const runtime = is.runtime.test(q) && RUNTIMES.some(([r]) => r.test(q.replace(new RegExp(name.replace(/[^\w]/g, "\\$&"), "ig"), "")));
  if (runtime) return "runtime";
  return (["version", "licence", "language", "needs", "changes", "alive", "build"] as const).find((k) => is[k].test(q)) ?? null;
}

const GONE = /\b(?:no longer (?:being )?(?:actively )?(?:maintained|developed|supported)|(?:is|are|now|been) (?:officially )?(?:deprecated|unmaintained|archived|discontinued|abandoned)|not (?:being )?(?:actively )?maintained|looking for (?:a |new )?maintainers?|maintenance mode|future (?:\S+ )?development (?:will|happens|takes place)|has moved to|superseded by)\b/i;
/** What the files say, or null when they don't and the docs should be searched instead. */
export function factOf(p: Project, kind: Asks, question: string, readme?: File): Fact | null {
  if (kind === "version") {
    const v = versionOf(p); if (v) return { quotes: v.quotes, path: v.path, lines: v.lines, live: "release" };
    const f = log(p), n = f && entryIn(f);
    return f && n ? { quotes: [quote(lineAt(f.text, n).replace(/^#+\s*/, ""))], path: f.path, lines: [n], live: "release", note: `The newest entry in ${f.path}` } : { quotes: [], path: null, lines: [], live: "release" };
  }
  if (kind === "licence") return licenceOf(p);
  if (kind === "language") {
    if (p.partial) return null;
    const { shares, files } = languages(p.tree), pc = (n: number) => `${Math.round(n * 100)}%`, rest = shares.slice(1, 3).filter((s) => s.share >= 0.05);
    // A repo that only gathers others with submodules says nothing about them.
    if (!shares.length || (files < 6 && p.tree.some((f) => f.path === ".gitmodules"))) return null;
    // "Mostly" is for a lead. At 51% and 49% the honest answer is both.
    const [one, two, ...others] = shares, tail = others.slice(0, 1).filter((s) => s.share >= 0.05).map((s) => `, then ${s.name} ${pc(s.share)}`).join(""), note = `Counted from the size of its ${files.toLocaleString("en-US")} code files, without bundled libraries`;
    if (two && one!.share - two.share < 0.1) return { quotes: [quote(`${one!.name} and ${two.name}, ${pc(one!.share)} and ${pc(two.share)} of the code${tail}.`)], path: null, lines: [], note };
    return { quotes: [quote(`${shares[0]!.share > 0.95 ? "" : "Mostly "}${shares[0]!.name}, ${pc(shares[0]!.share)} of the code${rest.length ? `, then ${rest.map((s) => `${s.name} ${pc(s.share)}`).join(" and ")}` : ""}.`)], path: null, lines: [], note };
  }
  if (kind === "needs") return dependenciesOf(p);
  if (kind === "runtime") return runtimeOf(p, question);
  if (kind === "build") return commandOf(p, "build");
  if (kind === "changes") {
    const f = log(p), asked = new RegExp(NUMBER, "i").exec(question)?.[0];
    if (!f) return { quotes: [], path: null, lines: [], live: "release" };
    const n = entryIn(f, asked); if (asked && !n) return null;
    const from = (n ?? 1) - 1, body = f.text.split("\n").slice(from + 1), points = body.slice(0, Math.max(0, body.findIndex((l, i) => i > 0 && /^#{1,2} /.test(l)) + 1 || 40)).map((l, i) => ({ l: l.trim(), n: from + i + 2 })).filter((x) => /^(?:[-*+]|\d+[.)])\s+\S/.test(x.l)).slice(0, 3);
    return { quotes: [quote(lineAt(f.text, from + 1).replace(/^#+\s*/, "")), ...points.map((x) => quote(x.l.replace(/^(?:[-*+]|\d+[.)])\s+/, "")))].filter((x) => /\w/.test(x.text)), path: f.path, lines: [from + 1, ...points.map((x) => x.n)] };
  }
  // Someone gave up on it: the README's first screens say so. Otherwise the commits do.
  const said = readme?.text.split("\n").slice(0, 60).findIndex((l) => GONE.test(l) && /\b(?:project|repo\w*|package|library|plugin|this|module|gem|crate|development)\b/i.test(l) && !/\bversions?\b/i.test(l)) ?? -1;
  return said >= 0 ? { quotes: [quote(lineAt(readme!.text, said + 1).replace(/^[>#*\s]+/, "").replace(/^\[!\w+\]\s*/, ""))], path: readme!.path, lines: [said + 1], live: "pulse" } : { quotes: [], path: null, lines: [], live: "pulse" };
}
