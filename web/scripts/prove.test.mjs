import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { prove, report, sort, standIns } from "../../integrations/prove/prove.mjs";

const RUN = "node --test {tests}";
/** A repository with `before` on main and `after` on a branch. */
function repo(t, before, after) {
  const dir = mkdtempSync(join(tmpdir(), "prove-")), git = (...a) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...a], { cwd: dir, encoding: "utf8" });
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const put = (files) => { for (const [path, text] of Object.entries(files)) { mkdirSync(dirname(join(dir, path)), { recursive: true }); if (text === null) rmSync(join(dir, path)); else writeFileSync(join(dir, path), text); } git("add", "-A"); git("commit", "-qm", "x"); };
  git("init", "-q", "-b", "main"); put(before); git("switch", "-qc", "fix"); put(after);
  return { dir, git, go: (command = RUN, seconds = 60) => prove({ dir, base: "main", command, seconds }) };
}
const ADD = (body) => `exports.add = (a, b) => ${body};\n`, CHECK = (a, b, sum) => `const { add } = require("./add.js");\nrequire("node:test")("adds", () => require("node:assert").equal(add(${a}, ${b}), ${sum}));\n`;

test("a test that fails on the old code proves the fix, and the branch is left as it was", (t) => {
  const r = repo(t, { "add.js": ADD("a - b") }, { "add.js": ADD("a + b"), "add.test.js": CHECK(1, 2, 3) }), got = r.go();
  assert.equal(got.verdict, "proven");
  assert.match(readFileSync(join(r.dir, "add.js"), "utf8"), /a \+ b/);
  assert.equal(r.git("status", "--porcelain"), "");
  assert.match(report(got), /How it failed without the change/);
});
test("a test that passes either way is called out by name", (t) => {
  const got = repo(t, { "add.js": ADD("a - b") }, { "add.js": ADD("a + b"), "add.test.js": CHECK(1, 0, 1) }).go();
  assert.equal(got.verdict, "unproven");
  assert.match(report(got), /`add\.test\.js`/);
});
test("a good test doesn't vouch for the one beside it", (t) => {
  const got = repo(t, { "add.js": ADD("a - b") }, { "add.js": ADD("a + b"), "add.test.js": CHECK(1, 2, 3), "zero.test.js": CHECK(1, 0, 1) }).go();
  assert.equal(got.verdict, "partly");
  assert.match(report(got), /`zero\.test\.js`/); assert.doesNotMatch(report(got).split("<details>")[0], /`add\.test\.js`/);
});
test("a file the change added is taken away, and one it deleted comes back", (t) => {
  const r = repo(t, { "old.js": "exports.x = 1;\n", "a.js": "module.exports = require('./old.js');\n" }, { "old.js": null, "new.js": "exports.x = 2;\n", "a.js": "module.exports = require('./new.js');\n", "a.test.js": 'require("node:test")("x", () => require("node:assert").equal(require("./a.js").x, 2));\n' }), got = r.go();
  assert.equal(got.verdict, "proven");
  assert.equal(existsSync(join(r.dir, "old.js")), false); assert.equal(existsSync(join(r.dir, "new.js")), true);
});
test("says so when no test came, when only tests changed, and when they fail as they are", (t) => {
  assert.equal(repo(t, { "add.js": ADD("a - b") }, { "add.js": ADD("a + b") }).go().verdict, "no-tests");
  assert.equal(repo(t, { "add.js": ADD("a + b") }, { "add.test.js": CHECK(1, 2, 3), "README.md": "hi" }).go().verdict, "no-code");
  assert.equal(repo(t, { "add.js": ADD("a - b") }, { "add.js": ADD("a * b"), "add.test.js": CHECK(1, 2, 3) }).go().verdict, "broken");
});
test("a failing test without a fix is a bug report, and a passing one isn't", (t) => {
  const got = repo(t, { "add.js": ADD("a - b") }, { "add.test.js": CHECK(1, 2, 3), "zero.test.js": CHECK(1, 0, 1) }).go(), said = report(got);
  assert.equal(got.verdict, "shown");
  assert.match(said, /`add\.test\.js`/); assert.doesNotMatch(said, /`zero\.test\.js`/); assert.match(said, /only a person can answer/);
  assert.equal(repo(t, { "add.js": ADD("a - b") }, { "add.test.js": CHECK(1, 2, 3) }).go("no-such-runner {tests}").verdict, "absent");
});
test("never touches work that isn't committed", (t) => {
  const r = repo(t, { "add.js": ADD("a - b") }, { "add.js": ADD("a + b"), "add.test.js": CHECK(1, 2, 3) });
  writeFileSync(join(r.dir, "add.js"), "// half done\n");
  assert.equal(r.go().verdict, "dirty"); assert.equal(readFileSync(join(r.dir, "add.js"), "utf8"), "// half done\n");
});
test("a command that isn't there, or never ends, is no verdict on the change", (t) => {
  const files = [{ "add.js": ADD("a - b") }, { "add.js": ADD("a + b"), "add.test.js": CHECK(1, 2, 3) }];
  assert.equal(repo(t, ...files).go("no-such-runner {tests}").verdict, "absent");
  assert.equal(repo(t, ...files).go("sleep 5 # {tests}", 1).verdict, "slow");
});
test("a file name can't run a command", (t) => {
  const evil = "$(touch owned)'; touch owned;'.test.js", r = repo(t, { "add.js": ADD("a - b") }, { "add.js": ADD("a + b"), [evil]: CHECK(1, 2, 3) });
  r.go(); assert.equal(existsSync(join(r.dir, "owned")), false);
});
test("knows a test from the code in the languages people use", () => {
  const is = (path) => { const s = sort([{ how: "M", path }]); return s.run.length ? "test" : s.tests.length ? "helper" : s.code.length ? "code" : "prose"; };
  for (const p of ["tests/test_cli.py", "src/a.test.ts", "pkg/x_test.go", "src/test/java/FooTest.java", "spec/a_spec.rb", "tests/it.rs", "lib/widget_test.dart"]) assert.equal(is(p), "test", p);
  for (const p of ["tests/conftest.py", "tests/data/in.json", "src/__snapshots__/a.snap", "pkg/testdata/x.txt"]) assert.equal(is(p), "helper", p);
  for (const p of ["src/latest.py", "contest/main.go", "src/attestation.ts", "package.json", "src/testimonials.tsx"]) assert.equal(is(p), "code", p);
  for (const p of ["README.md", ".github/workflows/ci.yml"]) assert.equal(is(p), "prose", p);
});
test("says when a test leans on a fake that came with it, since the bug may only live in the fake", (t) => {
  const FAKE = `class FakeAdder { base() { return 1; } }\n${CHECK(1, 2, 3)}`;
  const got = repo(t, { "add.js": ADD("a - b") }, { "add.js": ADD("a + b"), "add.test.js": FAKE }).go();
  assert.equal(got.verdict, "proven");
  assert.match(report(got), /stand-in written for them \(`FakeAdder`\)/);
  assert.doesNotMatch(report(repo(t, { "add.js": ADD("a - b") }, { "add.js": ADD("a + b"), "add.test.js": CHECK(1, 2, 3) }).go()), /stand-in/);
});
test("knows a new fake from an old one, an error type and the project's own files", () => {
  assert.deepEqual(standIns("+class FakeHdfsClient:\n+class FakeHdfsError(Exception):\n class FakeOld:\n-class FakeGone:\n+vi.mock('stripe', () => ({}))\n+vi.mock('./local')\n+vi.mock('@/lib/db')\n+class FakeHdfsClient:"), ["FakeHdfsClient", "stripe"]);
});
