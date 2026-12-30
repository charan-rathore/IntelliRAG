import test from "node:test";
import assert from "node:assert/strict";
import { asked, breaks, params, RepoReader, type PullFile } from "./pr-review";
import { closes, kindOf, NothingNew, openWith, pullFrom, pushedFrom, questions, readPull, readPushed, type Review } from "./pr-review-run";
import { handleReviewRequest } from "./pr-review.server";
import { REVIEW_EXAMPLE } from "./review-example";

// The action is plain JavaScript, with no types to check.
const { closes: actionCloses } = (await import(new URL("../../../integrations/prove/attempts.mjs", import.meta.url).href)) as { closes: typeof closes };

const file = (filename: string, ...lines: string[]): PullFile => ({ filename, status: "modified", patch: `@@ -1,9 +1,9 @@ x\n${lines.join("\n")}`, additions: 1, deletions: 1 });
const ask = (files: PullFile[], repo: Record<string, string>) => { const r = new RepoReader(asked(files), files.map((f) => f.filename)); for (const [p, t] of Object.entries(repo)) if (r.wants(p, t.length)) r.look(p, t); return r.answer(null); };

test("a call to a function that's gone is left behind, with its line", () => {
  const a = ask([file("src/io.py", "-def read_config(path):", "-    pass", "+x = 1")], { "src/io.py": "x = 1\n", "src/app.py": "import io\n\ncfg = read_config('a')\n", "docs/x.md": "read_config()" });
  assert.deepEqual(a.left.map((l) => [l.name, l.how, l.places[0]!.path, l.places[0]!.line, l.count]), [["read_config", "gone", "src/app.py", 3, 1]]);
  assert.deepEqual(a.map, [0, 2, 1]);
});
test("nothing is left behind when it moved, when another file still has one, or when only a comment says its name", () => {
  const gone = file("a.py", "-def read_config(path):");
  assert.equal(ask([gone, file("b.py", "+def read_config(path):")], { "b.py": "def read_config(path):\n", "c.py": "read_config(1)\n" }).left.length, 0);
  assert.equal(ask([gone], { "other.py": "def read_config(path): pass\n", "c.py": "read_config(1)\n" }).left.length, 0);
  assert.equal(ask([gone], { "c.py": "# read_config(1) went away\n" }).left.length, 0);
});
test("a changed function counts only when an old call would stop fitting", () => {
  const change = (was: string, now: string) => ask([file("a.ts", `-export function openFile(${was}) {`, `+export function openFile(${now}) {`)], { "a.ts": `export function openFile(${now}) {`, "b.ts": "openFile(p);" }).left.length;
  assert.equal(change("path: string", "path: string, mode: Mode"), 1);
  assert.equal(change("path: string", "path: string, mode?: Mode"), 0);
  assert.equal(change("path: string", "path: string, mode = 'r'"), 0);
  assert.equal(change("path: string, mode?: Mode", "path: string"), 0);
  assert.equal(change("path: string", "path: URL"), 0);
});
test("arguments are cut at their own commas, over as many lines as they take", () => {
  assert.deepEqual(params("a: dict[str, int] = {1: 2},\n    b=(1, 2),  # why, though\n    *rest):"), ["a: dict[str, int] = {1: 2}", "b=(1, 2)", "*rest"]);
  assert.equal(params("a, b"), null);
  assert.equal(breaks(["self", "a"], ["self", "a", "*args"], "py"), false);
  assert.equal(breaks(["&self", "a: u8"], ["&self", "a: u8", "b: u8"], "rs"), true);
});
test("a helper the repo already has is found, and one that only shares a name isn't", () => {
  const files = [file("web/a.ts", "+const hostOf = (url: string) => new URL(url).hostname;", "+const nameOf = (path: string) => path;")];
  const a = ask(files, { "lib/b.ts": "export const hostOf = (u: string) => {\n};\nexport function nameOf(code: string) {}\n", "test/c.test.ts": "const hostOf = (u: string) => u;" });
  assert.deepEqual(a.twins.map((t) => [t.name, t.place.path]), [["hostOf", "lib/b.ts"]]);
});
test("a method named the same in two classes is not a copy", () => {
  assert.equal(ask([file("a.go", "+func (r *Reader) ReadAll(p string) error {")], { "b.go": "func (w *Other) ReadAll(p string) error {\n" }).twins.length, 0);
});

test("the issues it closes are read as the action reads them", () => {
  for (const t of ["Fixes #12", "closes: a/b#3 and resolves https://github.com/a/b/issues/9", "fixes c/d#4", "<!-- fixes #1 -->see #2", "```\nfixes #5\n```"]) assert.deepEqual(closes(t, "a/b"), actionCloses(t, "a/b"));
  assert.deepEqual(closes("Fixes #12, resolves a/b#3", "a/b"), [12, 3]);
});
test("a pull request can be pasted from any of its tabs", () => {
  for (const t of ["https://github.com/a/b.js/pull/12/files#diff-1", "github.com/a/b.js/pull/12?w=1", "a/b.js#12", " a/b.js/pull/12 "]) assert.deepEqual(pullFrom(t), { repo: "a/b.js", number: 12 });
  for (const t of ["a/b", "https://github.com/a/b/issues/12", "hello"]) assert.equal(pullFrom(t), null);
  assert.deepEqual(["go.sum", "tests/test_a.py", "README.md", "src/a.py"].map(kindOf), ["made", "tests", "docs", "code"]);
});
test("GitHub refusing to search is not the same as nobody trying", async () => {
  const pr = { title: "x", body: "Fixes #7", state: "open", merged_at: null, created_at: "2026-12-01T00:00:00Z", html_url: "u", changed_files: 1, user: { login: "me" }, head: { sha: "h" }, base: { sha: "b" } };
  const earlier = { number: 3, html_url: "e", state: "closed", created_at: "2026-11-01T00:00:00Z", title: "t", body: "fixes #7", user: { login: "you" }, pull_request: { merged_at: null } };
  const gh = (search: () => unknown) => async <T,>(p: string) => (p.startsWith("/search") ? search() : p.includes("/files") ? [{ filename: "a.py", status: "modified", patch: "@@ -1 +1 @@\n-a\n+b", additions: 1, deletions: 1 }] : pr) as T;
  const r = await readPull("a/b", 9, gh(() => ({ items: [earlier, { ...earlier, number: 4, user: { login: "me" } }, { ...earlier, number: 5, body: "see #7" }] })));
  assert.deepEqual(r.earlier?.map((e) => e.number), [3]);
  assert.deepEqual(questions({ ...r, around: null }), ["#3 tried this before. What's different this time?", "Is there a test that fails without this change?"]);
  assert.equal((await readPull("a/b", 9, gh(() => { throw new Error("403"); }))).earlier, null);
});
test("a branch can be checked before it's a pull request", async () => {
  assert.deepEqual(pushedFrom("https://github.com/me/lib/pull/new/fix/the-bug"), { repo: "me/lib", branch: "fix/the-bug" });
  assert.deepEqual(pushedFrom("https://github.com/a/lib/compare/main...me:lib:fix/the-bug?expand=1"), { repo: "a/lib", base: "main", owner: "me", name: "lib", branch: "fix/the-bug" });
  assert.deepEqual(pushedFrom("github.com/a/lib/compare/fix"), { repo: "a/lib", branch: "fix" });
  for (const t of ["https://github.com/a/b/pull/12", "a/b", "me"]) assert.equal(pushedFrom(t), null);
  assert.equal(pullFrom("https://github.com/me/lib/pull/new/fix"), null);
  const seen: string[] = [], changed = [file("src/x.ts", "-export function old(a) {")];
  const gh = (files: PullFile[]) => async <T,>(path: string) => { seen.push(path); return (path === "/repos/me/lib" ? { full_name: "me/lib", name: "lib", default_branch: "stale", owner: { login: "me" }, parent: { full_name: "a/lib", default_branch: "main" } } : path.includes("/compare/") ? { files, merge_base_commit: { sha: "b" }, commits: [{ sha: "h", commit: { message: "Fix the crash\n\nFixes #7" } }, { sha: "m", commit: { message: "Merge branch 'main'" } }] } : { items: [{ number: 3, html_url: "", state: "closed", created_at: "2020", title: "Fix #7", body: "", user: { login: "x" } }, { number: 4, html_url: "", state: "open", created_at: "2020", title: "Fix #7", body: "", user: { login: "me" } }] }) as T; };
  const r = await readPushed({ repo: "me/lib", branch: "fix/the-bug" }, gh(changed));
  // Compared with the project it was copied from, not with the copy's own old main.
  assert.ok(seen.includes("/repos/a/lib/compare/main...me:lib:fix%2Fthe-bug?per_page=100"));
  assert.deepEqual([r.repo, r.from, r.head, r.state, r.title, r.issues, r.earlier?.map((e) => e.number)], ["a/lib", "me/lib", "m", "not open yet", "Fix the crash", [7], [3]]);
  assert.equal(new URL(openWith(r, "a & b\n#7")!).searchParams.get("body"), "a & b\n#7");
  assert.equal(openWith(r, "x".repeat(9000)), null);
  await assert.rejects(readPushed({ repo: "me/lib", branch: "fix" }, gh([])), NothingNew);
});
test("one forgotten call is asked about as one call", () => {
  const left = (count: number) => questions({ ...REVIEW_EXAMPLE, earlier: [], issues: [], around: { ...REVIEW_EXAMPLE.around!, twins: [], left: [{ name: "f", family: "js", how: "changed", path: "a.ts", was: "f(a)", now: "f(a, b)", count, files: 1, places: [{ path: "b.ts", line: 5, text: "f(1)" }] }] } })[0]!;
  assert.match(left(1), /Does the call in `b\.ts:5` still work\?/);
  assert.match(left(2), /Do the 2 calls outside/);
});
test("the server takes names and nothing else", async () => {
  const post = (body: object) => handleReviewRequest(new Request("http://x/api/review", { method: "POST", body: JSON.stringify(body) }));
  for (const bad of [{}, { repo: "a/b", head: "main", asked: [], touched: [] }, { repo: "a/b", head: "a".repeat(40), asked: [{ name: "a|b", family: "py", how: "gone", path: "x" }], touched: [] }]) assert.equal((await post(bad)).status, 400);
});
test("the example's map and its own words agree", () => {
  const r: Review = REVIEW_EXAMPLE;
  assert.equal(r.around!.map.length, r.around!.files);
  assert.ok(questions(r).length > 0);
});
