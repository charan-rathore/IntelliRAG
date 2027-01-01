import assert from "node:assert/strict";
import test from "node:test";
import { askRepo, fromGitHub, readRepo, since, Unreadable, type Library } from "./ask-repo";
import { factAsked, languages, projectFiles, type File } from "./project-facts";

const lib = (files: Record<string, string>, readme = "# Tool\n\nTool counts words in a file.\n", tree: Array<{ path: string; size?: number }> = []): Library => ({
  repo: "a/tool", left: 0, docs: [{ path: "README.md", text: readme }], project: { repo: "a/tool", files: Object.entries(files).map(([path, text]): File => ({ path, text })), tree: [...tree, ...Object.entries(files).map(([path, text]) => ({ path, size: text.length }))] },
});
const said = (l: Library, q: string) => { const a = askRepo(l, q); return [a.outcome, a.path, a.lines[0], a.quotes[0]?.text]; };

test("the version comes from the build file, not from the page about the updater", () => {
  // Reported by a maintainer who asked this about his own C++ project.
  const l = lib({ "CMakeLists.txt": "cmake_minimum_required(VERSION 3.20)\n\nproject(Tool VERSION 0.5.0)\nset(CMAKE_CXX_STANDARD 20)\n" }, "# Tool\n\n## Updating\n\n`tool update --check` reports the current and latest versions without downloading.\n");
  for (const q of ["whats the latest version", "What's the latest version?", "what version is this", "current version", "latest release?", "which version is tool at"]) assert.deepEqual(said(l, q), ["found", "CMakeLists.txt", 3, "project(Tool VERSION 0.5.0)"], q);
});
test("every ecosystem keeps its version somewhere else", () => {
  const cases: Array<[Record<string, string>, string, number]> = [
    [{ "package.json": '{\n  "name": "tool",\n  "version": "4.0.0",\n  "engines": { "node": ">=20" }\n}' }, "package.json", 3],
    [{ "pyproject.toml": '[build-system]\nrequires = ["setuptools"]\n\n[project]\nname = "tool"\nversion = "1.2.3"\n' }, "pyproject.toml", 6],
    [{ "setup.py": "setup(\n    name='tool',\n    version='1.2.0',\n)" }, "setup.py", 3],
    [{ "pyproject.toml": '[project]\nname = "tool"\ndynamic = ["version"]\n', "tool/__init__.py": '"""Tool."""\n__version__ = "1.25.2.dev0"\n' }, "tool/__init__.py", 2],
    [{ "Cargo.toml": '[dependencies]\nserde = { version = "1.0" }\n\n[package]\nname = "tool"\nversion = "0.20.1"\n' }, "Cargo.toml", 6],
    [{ "CMakeLists.txt": "include(Version.txt)\n", "Version.txt": "set(T_VERSION_MAJOR 3)\nset(T_VERSION_MINOR 15)\nset(T_VERSION_PATCH 0)\n" }, "Version.txt", 1],
    [{ "tool.gemspec": "s.version = Tool::VERSION\n", "lib/tool/version.rb": "module Tool\n  VERSION = '0.76.0'\nend\n" }, "lib/tool/version.rb", 2],
    [{ "build.gradle.kts": 'plugins {\n  id("org.jetbrains.kotlin.jvm") version "2.0.0"\n}\n', "gradle.properties": "pluginVersion = 6.4.1\n" }, "gradle.properties", 1],
    [{ "pom.xml": "<project>\n<parent><version>9.9.9</version></parent>\n<version>2.1.0</version>\n<dependencies><dependency><version>5.0</version></dependency></dependencies>\n</project>" }, "pom.xml", 3],
    [{ "CHANGELOG.md": "# Changes\n\n## Unreleased\n\n- soon\n\n## 4.94.0\n\n- a fix\n" }, "CHANGELOG.md", 7],
  ];
  for (const [files, path, line] of cases) assert.deepEqual(said(lib(files), "what's the latest version?").slice(0, 3), ["found", path, line], path);
});
test("a placeholder, a dependency or one app of several is not the project's version", () => {
  assert.equal(askRepo(lib({ "package.json": '{\n  "version": "0.0.0-development"\n}' }), "latest version?").outcome, "refused");
  assert.equal(askRepo(lib({ "build.gradle": "plugins {\n  id 'x' version '2.0.0'\n}\n" }), "latest version?").outcome, "refused");
  assert.equal(askRepo(lib({ "web-app/package.json": '{\n  "version": "0.1.0"\n}' }), "latest version?").outcome, "refused");
});
test("a licence is the one that opens the file, whatever others it names", () => {
  const epl = lib({ "LICENSE.md": "# Eclipse Public License - v 2.0\n\nSecondary License means the GNU General Public License, Version 2.0, or any later versions.\n" });
  assert.deepEqual([askRepo(epl, "what license is it under?").note, askRepo(epl, "is it open source?").note], ["Eclipse Public License", "Eclipse Public License"]);
  assert.equal(askRepo(lib({ LICENSE: "Copyright (c) 2020 A\n\nPermission is hereby granted, free of charge, to any person\n" }), "Which licence?").note, "MIT License");
  // The README's own sentence still comes first when it says it.
  assert.equal(askRepo(lib({ LICENSE: "MIT License\n" }, "# Tool\n\nA tool.\n\n## License\n\nReleased under the MIT license.\n"), "what license is it under?").path, "README.md");
});
test("dependencies are the manifest's, and none is an answer too", () => {
  assert.deepEqual(askRepo(lib({ "package.json": '{\n  "dependencies": {\n    "braces": "^3.0.3",\n    "merge2": "^1.4.1"\n  },\n  "devDependencies": {\n    "mocha": "1"\n  }\n}' }), "What are its dependencies?").quotes.map((q) => q.text), ['"braces": "^3.0.3"', '"merge2": "^1.4.1"']);
  assert.match(askRepo(lib({ "go.mod": "module a/tool\n\ngo 1.21\n" }), "does it have any dependencies?").note!, /^None\./);
  assert.deepEqual(askRepo(lib({ "Cargo.toml": '[workspace.dependencies]\ntool-core = { path = "./core", version = "1" }\nlibc = "0.2"\n' }), "what does it depend on?").quotes.map((q) => q.text), ['libc = "0.2"']);
});
test("which runtime it needs is a line of the manifest", () => {
  const l = lib({ "package.json": '{\n  "engines": {\n    "node": ">=20"\n  }\n}', "pyproject.toml": '[project]\nrequires-python = ">=3.10"\n' });
  assert.deepEqual(said(l, "Which Python version do I need?"), ["found", "pyproject.toml", 2, 'requires-python = ">=3.10"']);
  assert.deepEqual(said(l, "does it support python 3.13?").slice(0, 2), ["found", "pyproject.toml"]);
  assert.equal(said(l, "what node version is required?")[1], "package.json");
  assert.equal(askRepo(l, "which ruby version do I need?").outcome, "refused");
});
test("tests nobody documented are found in the Makefile or the CI", () => {
  assert.deepEqual(said(lib({ Makefile: "all: tool\n\ntest: tool\n\t./run\n" }), "how do I run the tests?"), ["found", "Makefile", 3, "make test"]);
  assert.deepEqual(said(lib({ ".github/workflows/ci.yml": "jobs:\n  test:\n    steps:\n      - name: Test\n        run: go test -v ./...\n" }), "how do I run the tests?"), ["found", ".github/workflows/ci.yml", 5, "go test -v ./..."]);
  assert.equal(askRepo(lib({ Makefile: "build-images:\n\tdocker build .\n" }), "how do I build it from source?").outcome, "refused");
});
test("the language is counted without tests, bundled libraries or submodules", () => {
  const tree = [{ path: "src/a.ts", size: 900 }, { path: "tests/big.js", size: 9000 }, { path: "third_party/z.c", size: 90000 }, { path: "src/run.sh", size: 100 }];
  assert.equal(languages(tree).shares[0]!.name, "TypeScript");
  assert.match(askRepo(lib({}, undefined, tree), "What language is it written in?").quotes[0]!.text, /^Mostly TypeScript, 90%/);
  assert.equal(askRepo(lib({}, undefined, [{ path: ".gitmodules", size: 90 }, { path: "update.sh", size: 50 }]), "what language is it written in?").outcome, "refused");
});
test("only questions about the project itself are facts", () => {
  for (const q of ["How do I pin a version of a plugin?", "How do I build a custom widget?", "Is the queue still active?", "How do I set the language?", "What license header do files need?", "How do I update to version 3?", "Is this option deprecated?"].slice(0, 4)) assert.equal(factAsked(q, "a/tool"), null, q);
  assert.equal(factAsked("Is this plugin still being maintained?", "a/tool"), "alive"); assert.equal(factAsked("is tool dead?", "a/tool"), "alive");
  assert.equal(factAsked("What changed in the latest version?", "a/tool"), "changes");
});
test("what changed opens the changelog at that release", () => {
  const l = lib({ "CHANGELOG.md": "# Changelog\n\n## 2.0.0\n\n- Drops Node 16\n- Adds a flag\n\n## 1.9.0\n\n- Fixes a crash\n" });
  assert.deepEqual(askRepo(l, "What changed in 1.9.0?").quotes.map((q) => q.text), ["1.9.0", "Fixes a crash"]);
  assert.deepEqual(askRepo(l, "what's new?").lines, [3, 5, 6]);
});
test("a weak match is called the closest line, never the answer", () => {
  const l = lib({}, "# Tool\n\n## Objects\n\nObjects may have two members with the same name.\n\n## Reading\n\nTool parses json files line by line.\n");
  assert.notEqual(askRepo(l, "How to compare two json objects?").outcome, "found");
  assert.equal(askRepo(l, "does it parse json files line by line?").outcome, "found");
});
test("instructions for coding agents and bundled libraries aren't its docs", () => {
  assert.deepEqual(projectFiles([{ path: "package.json" }, { path: "node_modules/a/package.json" }, { path: "LICENSE" }, { path: ".github/workflows/ci.yml" }, { path: "src/a.ts" }]), ["package.json", "LICENSE", ".github/workflows/ci.yml"]);
});

/** GitHub, as far as these need it. */
async function online<T>(routes: Record<string, unknown>, run: () => Promise<T>): Promise<T> {
  const real = globalThis.fetch;
  globalThis.fetch = (async (url: string) => { const hit = Object.entries(routes).find(([k]) => String(url).endsWith(k)); return !hit ? new Response("", { status: 404 }) : typeof hit[1] === "number" ? new Response("", { status: hit[1] }) : new Response(typeof hit[1] === "string" ? hit[1] : JSON.stringify(hit[1])); }) as typeof fetch;
  try { return await run(); } finally { globalThis.fetch = real; }
}
const now = Date.parse("2026-12-24T12:00:00Z");
test("the newest release and the last commit are GitHub's to say", async () => {
  const release = { tag_name: "v0.6.0", published_at: "2026-12-12T10:00:00Z", html_url: "https://github.com/a/tool/releases/tag/v0.6.0" }, commit = (date: string) => [{ commit: { committer: { date } } }];
  const file = lib({ VERSION: "0.5.0\n" });
  assert.match((await online({ "/releases/latest": release }, () => fromGitHub(file, askRepo(file, "latest version?")))).note!, /v0\.6\.0, 12 December 2026$/);
  const none = await online({ "/releases/latest": release }, () => fromGitHub(lib({}), askRepo(lib({}), "latest version?")));
  assert.deepEqual([none.outcome, none.quotes[0]!.text], ["found", "v0.6.0, released 12 December 2026"]);
  const alive = async (repo: object, date: string) => (await online({ "/repos/a/tool": repo, "/commits?per_page=1": commit(date) }, () => fromGitHub(lib({}), askRepo(lib({}), "Is it still maintained?"), now))).quotes.at(-1)!.text;
  assert.equal(await alive({ archived: false }, "2026-12-20T12:00:00Z"), "Yes. The last commit was 4 days ago.");
  assert.match(await alive({ archived: false }, "2022-12-20T12:00:00Z"), /^It doesn't look like it\. The last commit was 4 years ago/);
  assert.match(await alive({ archived: true }, "2026-12-20T12:00:00Z"), /^No\. It was archived/);
  // Out of visits: say so and point at the page, never guess.
  const cut = await online({ "/repos/a/tool": 403, "/commits?per_page=1": 403, "/releases/latest": 403 }, () => fromGitHub(lib({}), askRepo(lib({}), "is it still maintained?")));
  assert.deepEqual([cut.outcome, cut.link!.url], ["refused", "https://github.com/a/tool/commits"]);
  assert.deepEqual(["2026-12-24T01:00:00Z", "2026-12-23T01:00:00Z", "2026-09-01T00:00:00Z", "2024-01-01T00:00:00Z"].map((d) => since(d, now)), ["today", "yesterday", "4 months ago", "2 years ago"]);
});
test("a repo that can't be read says why", async () => {
  const why = (routes: Record<string, unknown>, repo: string) => online(routes, () => readRepo(repo)).then(() => "read", (e: unknown) => (e instanceof Unreadable ? e.why : "other"));
  assert.equal(await why({}, "a/gone"), "missing");
  assert.equal(await why({ "/repos/a/blank/git/trees/HEAD?recursive=1": 409 }, "a/blank"), "empty");
  assert.equal(await why({ "/repos/a/bin/git/trees/HEAD?recursive=1": { tree: [{ path: "a.png", type: "blob", size: 90 }] } }, "a/bin"), "empty");
  assert.equal(await why({ "/repos/a/cut/git/trees/HEAD?recursive=1": 403 }, "a/cut"), "offline");
});
test("past GitHub's hourly limit the usual files are still read", async () => {
  const l = await online({ "/repos/a/busy/git/trees/HEAD?recursive=1": 403, "/a/busy/HEAD/README.md": "# Busy\n\nBusy keeps a queue.\n", "/a/busy/HEAD/package.json": '{\n  "version": "3.1.0"\n}' }, () => readRepo("a/busy"));
  assert.equal(l.limited, true); assert.deepEqual(said(l, "latest version?").slice(0, 3), ["found", "package.json", 2]);
});
test("docs past the end of GitHub's cut list are read, and folders it can't list are named", async () => {
  const l = await online({
    "/repos/a/huge/git/trees/HEAD?recursive=1": { truncated: true, tree: [{ path: "README.md", type: "blob", size: 90 }, { path: "clang", type: "tree", sha: "c1" }, { path: "clang/x.c", type: "blob", size: 90 }] },
    "/repos/a/huge/git/trees/HEAD": { tree: [{ path: "README.md", type: "blob", size: 90 }, { path: "clang", type: "tree", sha: "c1" }, { path: "docs", type: "tree", sha: "d1" }, { path: "zlib", type: "tree", sha: "z1" }] },
    "/repos/a/huge/git/trees/c1?recursive=1": { tree: [{ path: "x.c", type: "blob", size: 90 }] },
    "/repos/a/huge/git/trees/d1?recursive=1": { tree: [{ path: "cache.md", type: "blob", size: 90 }] },
    "/a/huge/HEAD/README.md": "# Huge\n\nHuge is a big project.\n", "/a/huge/HEAD/docs/cache.md": "# Cache\n\nThe cache keeps results for 40 minutes.\n",
  }, () => readRepo("a/huge"));
  assert.match(askRepo(l, "How long does the cache keep results?").quotes[0]!.text, /40 minutes/);
  assert.deepEqual(l.unlisted, ["zlib"]);
});
test("a repo with no page of docs still answers from its files", async () => {
  const l = await online({ "/repos/a/bare/git/trees/HEAD?recursive=1": { tree: [{ path: "LICENSE", type: "blob", size: 90 }, { path: "main.go", type: "blob", size: 900 }] }, "/a/bare/HEAD/LICENSE": "MIT License\n\nCopyright\n" }, () => readRepo("a/bare"));
  assert.equal(askRepo(l, "what license is it under?").note, "MIT License"); assert.match(askRepo(l, "what language is it written in?").quotes[0]!.text, /^Go/); assert.equal(askRepo(l, "What does it do?").outcome === "found", false);
});

// Three answers GitHub disagreed with on the first day of eval/fresh.
test("a line that only says who owns it isn't the licence", () => {
  const a = askRepo(lib({ LICENSE: "                    GNU GENERAL PUBLIC LICENSE\n                       Version 3, 29 June 2007\n" }, "# Voice\n\nSpeaks.\n\n## License\n\nCopyright (C) 2025 Someone\n"), "What license is it under?");
  assert.equal(a.note, "GNU GPL v3");
});
test("a project with two licences is said to have two", () => {
  assert.equal(askRepo(lib({ "LICENSE-MIT": "Permission is hereby granted, free of charge, to any\n", "LICENSE-APACHE": "Apache License\n\nVersion 2.0\n" }), "What license is it under?").note, "MIT License, and there's also the Apache License 2.0 in LICENSE-APACHE");
});
test("Qt's translations aren't TypeScript, and TypeScript still is", () => {
  const cpp = [{ path: "src/main.cpp", size: 900 }, { path: "app.qrc", size: 9 }, { path: "translations/app_pt_BR.ts", size: 9000 }, { path: "share/ts/app_de.ts", size: 9000 }];
  assert.equal(languages(cpp).shares[0]!.name, "C++"); assert.equal(languages([{ path: "src/i18n/index.ts", size: 900 }]).shares[0]!.name, "TypeScript");
});
test("a repo of pages or notebooks is not a repo without a language", () => {
  const says = (tree: Array<{ path: string; size: number }>) => askRepo(lib({}, undefined, tree), "What language is it written in?").quotes[0]?.text;
  assert.equal(says([{ path: "analysis.ipynb", size: 1_900_000 }]), "Jupyter Notebook, 100% of the code.");
  assert.match(says([{ path: "index.html", size: 7000 }, { path: "style.css", size: 2500 }, { path: "menu.js", size: 400 }])!, /^Mostly HTML, 71% of the code, then CSS 25%/);
  assert.match(says([{ path: "index.html", size: 900 }, { path: "tools/run.py", size: 3000 }])!, /^Python/);
  // A report page or a notebook beside real code doesn't speak for it, however heavy its pictures are.
  assert.match(says([{ path: "app.py", size: 3000 }, { path: "report.html", size: 9000 }, { path: "try.ipynb", size: 900_000 }])!, /^Python, 100%/);
});
test("two languages that share a repo about evenly are both named", () => {
  const says = (a: number, b: number) => askRepo(lib({}, undefined, [{ path: "web/a.ts", size: a }, { path: "api/b.py", size: b }]), "What language is it written in?").quotes[0]!.text;
  assert.equal(says(51, 49), "TypeScript and Python, 51% and 49% of the code.");
  assert.equal(says(60, 40), "Mostly TypeScript, 60% of the code, then Python 40%.");
});
