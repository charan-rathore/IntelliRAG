// A change is checked against the rest of its repository, and only inside the root.
// node mcp/test/check-changes.mjs   (no network; builds a small repository in tmp)
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const tmp = mkdtempSync(join(tmpdir(), "intellirag-changes-")), dir = join(tmp, "repo"), server = fileURLToPath(new URL("../dist/intellirag-mcp.mjs", import.meta.url));
mkdirSync(join(dir, "lib"), { recursive: true });
const git = (...a) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd: dir, stdio: "pipe" }), put = (p, t) => writeFileSync(join(dir, p), t);
const check = (args = {}) => JSON.parse(spawnSync(process.execPath, [server], { cwd: dir, input: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "check_changes", arguments: args } }) + "\n", env: { ...process.env, INTELLIRAG_MCP_ROOT: dir, INTELLIRAG_HOME: join(tmp, "home") }, encoding: "utf8" }).stdout.trim().split("\n")[0]).result;
const text = (r) => r.content[0].text;
try {
  git("init", "-q", "-b", "main");
  put("lib/io.py", "def read_config(path):\n    return path\n"); put("app.py", "from lib.io import read_config\nread_config('a')\n"); put("lib/urls.py", "def host_of(url):\n    return url\n");
  git("add", "."); git("commit", "-qm", "one");
  assert.match(text(check()), /Nothing has changed/);

  // Not committed, one file git doesn't know yet: both count.
  put("lib/io.py", "def load_settings(path):\n    return path\n"); put("lib/new.py", "def host_of(url):\n    return url\n");
  const r = check();
  assert.match(text(r), /LEFT BEHIND: read_config\(\) is gone, and 1 call outside the change still uses it:\n  app\.py:2/);
  assert.match(text(r), /ALREADY HERE: lib\/new\.py adds host_of\(\), and lib\/urls\.py:1 has one/);

  put("app.py", "from lib.io import load_settings\nload_settings('a')\n"); rmSync(join(dir, "lib/new.py"));
  assert.match(text(check()), /Nothing outside the change calls/);
  git("checkout", "-qb", "fix"); git("commit", "-qam", "two");
  assert.match(text(check()), /Checked 2 changed files/, "a committed branch is compared with where it left main");

  assert.match(text(check()), /merges cleanly/);
  // Both sides touch the same line.
  git("checkout", "-q", "main"); put("app.py", "from lib.io import read_config\nread_config('b')\n"); git("commit", "-qam", "three"); git("checkout", "-q", "fix");
  assert.match(text(check()), /WON'T MERGE: app\.py changed on both sides/);
  const before = git("status", "--porcelain").toString(), key = `ghp_${"a1B2".repeat(9)}`;
  put("lib/more.py", `TOKEN = "${key}"\n# ... rest of the code remains unchanged\n`);
  const left = text(check());
  assert.match(left, /A KEY: lib\/more\.py:1/); assert.ok(!left.includes(key), "a key is never repeated"); assert.match(left, /LEFT IN: lib\/more\.py:2/);
  rmSync(join(dir, "lib/more.py")); assert.equal(git("status", "--porcelain").toString(), before, "looking changes nothing"); assert.equal(git("stash", "list").toString(), "");

  // The person answers. A thin answer comes back with what's missing.
  const ask = (args) => JSON.parse(spawnSync(process.execPath, [server], { cwd: dir, input: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "explain_change", arguments: args } }) + "\n", env: { ...process.env, INTELLIRAG_MCP_ROOT: dir, INTELLIRAG_HOME: join(tmp, "home"), JEV_API_KEY: "", JEV_URL: "" }, encoding: "utf8" }).stdout.trim().split("\n")[0]).result;
  assert.match(text(ask({})), /ASK: What went wrong[\s\S]*Don't answer for them/);
  assert.match(text(ask({ why: "because it was wrong in some way before this" })), /NOT YET: Why did it happen/);

  assert.equal(check({ path: tmp }).isError, true, "outside the root");
  assert.equal(check({ base: "--output=x" }).isError, true, "a base is a name, never an option");
} finally { rmSync(tmp, { recursive: true, force: true }); }
console.log("check changes: ok");
