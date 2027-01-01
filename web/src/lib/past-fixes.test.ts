import assert from "node:assert/strict";
import { test } from "node:test";
import { goesWith, LOOKS, pastFixes, readPast, saysPast, withTest, type PastChange } from "./past-fixes";

const c = (...files: Array<string | [string, string, string?]>): PastChange => ({ sha: files.join(), title: `Change ${files.length}`, url: `https://x/${files.length}`, files: files.map((f) => (typeof f === "string" ? { filename: f, status: "modified" } : { filename: f[0], status: f[1], ...(f[2] && { previous_filename: f[2] }) })) });
const CORE = "src/click/core.py";

test("what changed together beats a name that only looks right", () => {
  const past = [c(CORE, "tests/test_options.py"), c(CORE, "tests/test_options.py", "CHANGES.rst"), c(CORE, "tests/test_basic.py")];
  assert.deepEqual(goesWith(CORE, past).map((t) => [t.path, t.times]), [["tests/test_options.py", 2], ["tests/test_basic.py", 1]]);
});
test("the name's guess is one vote, and is listed honestly when nothing backs it", () => {
  const past = [c(CORE, "tests/test_options.py"), c(CORE, "tests/test_options.py")];
  assert.deepEqual(goesWith(CORE, past, undefined, "tests/test_core.py").map((t) => [t.path, t.times]), [["tests/test_options.py", 2], ["tests/test_core.py", 0]]);
  assert.equal(goesWith(CORE, [c(CORE)], undefined, "tests/test_core.py")[0]!.times, 0);
});
test("a test that was moved goes by its new name, and one that was deleted isn't offered", () => {
  const moved = [c(CORE, ["tests/new/test_options.py", "renamed", "tests/test_options.py"]), c(CORE, "tests/test_options.py")];
  assert.deepEqual(goesWith(CORE, moved).map((t) => [t.path, t.times]), [["tests/new/test_options.py", 2]]);
  assert.deepEqual(goesWith(CORE, [c(CORE, ["tests/test_old.py", "removed"]), c(CORE, "tests/test_old.py")]), []);
});
test("a change that touched everything says nothing about what goes together", () => {
  const wide = c(CORE, ...Array.from({ length: 30 }, (_, i) => `tests/test_${i}.py`));
  assert.deepEqual(goesWith(CORE, [wide]), []);
});
test("data files and folders called test aren't the test", () => {
  assert.deepEqual(goesWith(CORE, [c(CORE, "tests/data/a.json", "tests/README.md")]), []);
});
test("the page says what it counted, and no more", () => {
  const p = readPast(CORE, [c(CORE, "tests/test_options.py", "CHANGES.rst", "docs/a.md"), c(CORE, "tests/test_options.py"), c(CORE)]);
  assert.equal(saysPast(p).head, "2 of the last 3 changes to this file came with a test.");
  assert.equal(saysPast(p).notes, "1 of the last 3 changes also added a line for the release notes, last in"); assert.equal(p.notes!.path, "CHANGES.rst");
  assert.equal(p.example!.files, 2, "the smallest one is the one to read");
  assert.match(saysPast(readPast(CORE, [c(CORE), c(CORE)])).head, /^None of the last 2 changes/);
  assert.match(saysPast(readPast(CORE, [])).head, /no earlier changes/);
  // A file's own first commit has nothing it goes with.
  assert.equal(readPast(CORE, [c([CORE, "added"])]).read, 0);
});
test("it asks GitHub for the list and ten changes, skips merges, and keeps what can't change", async () => {
  const asked: string[] = [], shelf = new Map<string, unknown>();
  const rows = [...Array(LOOKS)].map((_, i) => ({ sha: `s${i}`, html_url: `https://x/${i}`, parents: i === 3 ? [1, 2] : [1], commit: { message: `Fix ${i}\n\nlong` } }));
  const ask = async <T,>(p: string) => { asked.push(p); return (p.includes("?") ? rows : { files: [{ filename: CORE, status: "modified" }, { filename: "tests/test_options.py", status: "modified" }] }) as T; };
  const keep = async <T,>(k: string, get: () => Promise<T>) => { if (!shelf.has(k)) shelf.set(k, await get()); return shelf.get(k) as T; };
  const p = await pastFixes("pallets/click", CORE, ask, keep);
  assert.equal(asked.length, LOOKS); assert.equal(p.read, 9); assert.equal(p.tests[0]!.times, 9); assert.equal(p.example!.title, "Fix 0");
  await pastFixes("pallets/click", CORE, ask, keep); assert.equal(asked.length, LOOKS + 1, "the second time only the list is asked for");
});
test("the plan names the test that history found", () => {
  const pick = { number: 1, namedTest: "tests/test_command_decorators.py", guide: [{ title: "Turn it into a failing test", detail: "Add a test to `tests/test_command_decorators.py` that fails." }, { title: "Run", detail: "`pytest`" }] };
  const now = withTest(pick, "tests/test_basic.py");
  assert.equal(now.guide[0]!.detail, "Add a test to `tests/test_basic.py` that fails."); assert.equal(now.guide[1]!.detail, "`pytest`");
  assert.equal(pick.guide[0]!.detail.includes("decorators"), true, "the one it came from is left alone");
  const none = { namedTest: null, guide: [{ detail: "Look for its tests." }] }; assert.equal(withTest(none, "tests/a_test.py"), none);
});
