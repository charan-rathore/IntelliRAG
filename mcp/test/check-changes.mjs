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

  assert.equal(check({ path: tmp }).isError, true, "outside the root");
  assert.equal(check({ base: "--output=x" }).isError, true, "a base is a name, never an option");
} finally { rmSync(tmp, { recursive: true, force: true }); }
console.log("check changes: ok");
