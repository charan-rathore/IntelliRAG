import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";

const TOOL = fileURLToPath(new URL("./git-trail", import.meta.url));
let dir;
const env = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_SYSTEM: "/dev/null" };
const git = (...a) => execFileSync("git", ["-c", "user.name=a", "-c", "user.email=a@b", ...a], { cwd: dir, encoding: "utf8", env });
const trail = (...a) => { const r = spawnSync(process.execPath, [TOOL, ...a], { cwd: dir, encoding: "utf8", env }); return { code: r.status, out: r.stdout + r.stderr }; };
const put = (f, t) => writeFileSync(join(dir, f), t), read = (f) => readFileSync(join(dir, f), "utf8");
// The project: total() forgets the last number.
const BUG = "exports.total = (l) => {\n  let n = 0;\n  for (let i = 0; i < l.length - 1; i++) n += l[i];\n  return n;\n};\nexports.name = 'sum';\n", FIXED = BUG.replace("l.length - 1", "l.length");
const T = "const { total } = require('./sum');\nif (total([1, 2, 3]) !== 6) throw new Error('expected 6, got ' + total([1, 2, 3]));\n";
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "trail-test-")); git("init", "-q", "-b", "fix"); put("sum.js", BUG); put(".gitignore", ".env\n"); git("add", "-A"); git("commit", "-qm", "first"); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

test("from a wrong guess to the line that fixed it", () => {
  trail("start", "42", "it adds the wrong numbers"); put("sum.test.js", T);
  assert.equal(trail("run", "node", "sum.test.js").code, 1, "it passes the command's own result on");
  trail("think", "it stops one short, the last number is never added"); put("sum.js", FIXED);
  const ran = trail("run", "node", "sum.test.js"); assert.equal(ran.code, 0); assert.match(ran.out, /It passes now/);
  const green = trail("green").out; assert.match(green, /sum\.js:3/); assert.match(green, /\+ {3}for \(let i = 0; i < l\.length; i\+\+\)/); assert.doesNotMatch(green, /^sum\.test\.js:/m);
  const shared = trail("share").out;
  assert.match(shared, /\(#42\)/); assert.match(shared, /First guess:\*\* it adds the wrong numbers/); assert.match(shared, /expected 6, got 3/); assert.match(shared, /What was wrong:\*\* it stops one short/); assert.match(shared, /Why does that fix it\?/);
});

test("your branch, index and commits stay as they were", () => {
  put("other.js", "1\n"); git("add", "other.js"); put("other.js", "2\n");
  const before = [git("status", "--porcelain=v2"), git("log", "--format=%H", "fix"), git("diff", "--cached")];
  trail("start"); trail("run", "node", "-e", "1"); trail("think", "nothing yet"); trail("show");
  assert.deepEqual([git("status", "--porcelain=v2"), git("log", "--format=%H", "fix"), git("diff", "--cached")], before);
});

test("undo brings back work that was never committed, and can itself be undone", () => {
  trail("start"); put("sum.js", FIXED); put("idea.js", "good idea\n"); trail("run", "node", "-e", "1");
  put("sum.js", "broken"); rmSync(join(dir, "idea.js")); put("new.js", "x\n");
  trail("undo"); assert.equal(read("sum.js"), FIXED); assert.equal(read("idea.js"), "good idea\n"); assert.equal(existsSync(join(dir, "new.js")), false);
  const back = /git trail undo (\d+)/.exec(trail("undo", "1").out)[1]; assert.equal(read("sum.js"), BUG);
  trail("undo", back); assert.equal(read("sum.js"), FIXED);
});

test("sees an edit made in the same second as git's own last write, when the length is the same", () => {
  // Git compares times first, and a Mac's git compares whole seconds. It then looks inside any file as new as its index.
  git("config", "core.checkStat", "minimal"); const now = Math.floor(Date.now() / 1000) - 5, at = (f) => utimesSync(join(dir, f), now, now);
  at("sum.js"); git("update-index", "--refresh"); at(".git/index");
  put("sum.js", BUG.replace("'sum'", "'Sum'")); at("sum.js"); trail("start");
  assert.match(git("show", "refs/trail/fix:sum.js"), /'Sum'/);
});

test("what git ignores is neither kept nor removed", () => {
  put(".env", "KEY=secret\n"); trail("start"); trail("run", "node", "-e", "1"); put("sum.js", "x"); trail("undo", "1");
  assert.equal(read(".env"), "KEY=secret\n"); assert.doesNotMatch(git("ls-tree", "-r", "--name-only", "refs/trail/fix"), /\.env/);
});

test("smallest finds the change no test needs, and puts everything back", () => {
  trail("start"); put("sum.test.js", T); trail("run", "node", "sum.test.js");
  const mine = FIXED.replace("'sum'", "'Sum'"); put("sum.js", mine); trail("run", "node", "sum.test.js");
  const out = trail("smallest").out;
  assert.match(out, /needed\s+sum\.js:3/); assert.match(out, /still passes\s+sum\.js:6/); assert.match(out, /1 change the test doesn't notice/);
  assert.equal(read("sum.js"), mine); assert.match(trail("share").out, /1 of 2 changes are needed/);
});

test("a new file can be taken out and put back too", () => {
  trail("start"); put("sum.test.js", T); put("sum.js", FIXED); put("helper.js", "exports.x = 1;\n");
  assert.match(trail("smallest", "node", "sum.test.js").out, /still passes\s+helper\.js:1/); assert.equal(read("helper.js"), "exports.x = 1;\n");
});

test("the reason it keeps comes from the failure, never from a test that passed", () => {
  trail("start"); const why = (text) => { put("out.txt", text); trail("run", "node", "-e", "console.log(require('fs').readFileSync('out.txt','utf8'));process.exit(1)"); return trail("show").out.split("\n").filter((l) => /^ {12}\S/.test(l)).at(-1); };
  assert.match(why("not ok 1 - picks tox\n  error: 'Expected values to be strictly equal'\n  expected: 'tox'\n  actual: 'tox -e docs'\nok 3 - says so when nothing was expected\n# fail 1"), /expected 'tox', got 'tox -e docs'/);
  assert.match(why("    def test_a():\n>       assert f() == 2\nE       assert 1 == 2\n\nFAILED t.py::test_a - assert 1 == 2\n==== 1 failed ===="), /assert 1 == 2/);
  assert.match(why("thread 'main' panicked at src/a.rs:4:5:\nboom"), /panicked/);
});

test("it says when a change made no difference to the failure", () => {
  trail("start"); put("sum.test.js", T); trail("run", "node", "sum.test.js"); put("sum.js", BUG.replace("'sum'", "'Sum'"));
  assert.match(trail("run", "node", "sum.test.js").out, /same way as at step 2.*didn't reach the cause/); assert.match(trail("share").out, /After step 3 the test failed in the same way/);
  trail("undo", "2"); assert.equal(read("sum.js"), BUG);
  put("sum.js", FIXED); trail("run", "node", "sum.test.js"); assert.doesNotMatch(trail("green").out, /name/, "what was undone isn't part of the fix");
});

test("it asks about the code, not the comment above it", () => {
  trail("start"); put("sum.test.js", T); trail("run", "node", "sum.test.js"); put("sum.js", FIXED.replace("  for", "  // to the end\n  for")); trail("run", "node", "sum.test.js");
  assert.match(trail("share").out, /began to pass with `sum\.js:3`, `for \(let i/);
});

test("it says when a test has never failed", () => {
  trail("start"); assert.match(trail("run", "node", "-e", "1").out, /hasn't failed yet/); assert.match(trail("share").out, /Never saw it fail/); assert.match(trail("share").out, /How do you know it would catch the bug\?/);
});

test("names with spaces and brackets survive the trip", () => {
  put("a [1] b.js", "one\n"); git("add", "-A"); git("commit", "-qm", "odd"); trail("start"); put("a [1] b.js", "two\n"); trail("think", "x"); put("a [1] b.js", "three\n");
  trail("undo", "1"); assert.equal(read("a [1] b.js"), "one\n");
});

test("it explains itself when there is nothing to work with", () => {
  assert.match(trail("show").out, /No trail on this branch/); assert.equal(trail("nonsense").code, 1); trail("start"); assert.match(trail("start").out, /already has a trail/); assert.match(trail("green").out, /No command here/); assert.match(trail("undo", "99").out, /no step 99/);
  assert.match(trail("forget").out, /can't get them back/); trail("forget", "--yes"); assert.match(trail("show").out, /No trail/);
});

test("git push doesn't send it", () => {
  const far = mkdtempSync(join(tmpdir(), "trail-far-")); execFileSync("git", ["init", "-q", "--bare", far]); git("remote", "add", "origin", far); trail("start"); git("push", "-q", "-u", "origin", "fix");
  assert.doesNotMatch(execFileSync("git", ["for-each-ref"], { cwd: far, encoding: "utf8" }), /trail/); rmSync(far, { recursive: true, force: true });
});
