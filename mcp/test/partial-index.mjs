// What an index left out is said, with the files GitHub, and the network, are
// allowed to fail on. Runs the source against a stand-in for GitHub.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";

const sha = "a".repeat(40), blob = (path, size = 90) => ({ path, type: "blob", size });
const guides = Array.from({ length: 320 }, (_, i) => blob(`aaa/page-${String(i).padStart(3, "0")}.md`));
const pages = {
  "/repos/o/r/commits/HEAD": { sha },
  [`/repos/o/r/git/trees/${sha}?recursive=1`]: { tree: [...guides, blob("docs/C#/setup.md"), blob("docs/huge.md", 900_000), blob("docs/slow.md"), blob("readme.md")] },
  "/repos/o/small/commits/HEAD": { sha },
  [`/repos/o/small/git/trees/${sha}?recursive=1`]: { tree: [blob("docs/C#/setup.md"), blob("docs/gone.md"), blob("readme.md")] },
};
pages["/repos/o/versions/commits/HEAD"] = { sha };
pages[`/repos/o/versions/git/trees/${sha}?recursive=1`] = { tree: ["1.4", "2.9", "2.19"].flatMap((v) => ["install", "sessions", "queues"].map((n) => blob(`docs/${v}/${n}.md`))) };
const raw = (path) => /versions.*sessions/.test(path) ? `# Sessions\n\nSessions expire after ${/2\.19/.test(path) ? "12 hours" : "30 minutes"} of inactivity.\n` : /gone|slow/.test(path) ? null : /setup/.test(path) ? "# Setup\n\nThe C# client needs the sproketto adapter installed first.\n" : /readme/.test(path) ? "# Thing\n\nThing sorts parcels by weight before loading.\n" : "# Page\n\nNothing much here.\n";
const github = createServer((req, res) => {
  const path = decodeURIComponent(req.url.split("?")[0]) + (req.url.includes("recursive") ? "?recursive=1" : "");
  const body = path.startsWith("/raw/") ? raw(path) : pages[path] && JSON.stringify(pages[path]);
  if (path.includes("slow")) return req.socket.destroy();
  res.writeHead(body ? 200 : 404).end(body ?? "");
});
await new Promise((r) => github.listen(0, "127.0.0.1", r));
const at = `http://127.0.0.1:${github.address().port}`, home = mkdtempSync(join(tmpdir(), "intellirag-"));
writeFileSync(join(home, "stand-in.mjs"), `const real = fetch; globalThis.fetch = (u, o) => real(String(u).replace("https://api.github.com", "${at}").replace("https://raw.githubusercontent.com", "${at}/raw"), o);`);

// A folder of 4,100 generated files that sorts before the one somebody wrote.
const tree = mkdtempSync(join(tmpdir(), "intellirag-tree-"));
mkdirSync(join(tree, "api/models"), { recursive: true }); mkdirSync(join(tree, "lease"));
for (let i = 0; i < 4100; i++) writeFileSync(join(tree, `api/models/m${i}.py`), `class Model${i}:\n    pass\n`);
writeFileSync(join(tree, "lease/lock.py"), "def lease_expired(now, renewed):\n    \"\"\"A lease expired when the zorblat timer ran past its duration.\"\"\"\n    return now > renewed\n");

const server = spawn(process.execPath, ["--import", join(home, "stand-in.mjs"), fileURLToPath(new URL("../dist/intellirag-mcp.mjs", import.meta.url))], { stdio: ["pipe", "pipe", "inherit"], env: { ...process.env, INTELLIRAG_HOME: home, INTELLIRAG_MCP_ROOT: tree, INTELLIRAG_DATA: "", GITHUB_TOKEN: "" } });
let buf = "", next = 1;
const waiting = new Map();
server.stdout.on("data", (d) => { buf += d; let i; while ((i = buf.indexOf("\n")) >= 0) { const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1); waiting.get(m.id)?.(m.result); } });
const tool = (name, args) => new Promise((res) => { const id = next++; waiting.set(id, res); server.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } }) + "\n"); });

try {
  const small = await tool("index_github", { repo: "o/small" });
  assert.match(small.content[0].text, /Indexed 2 files.*Not read: 1 file that didn't load\./s);
  const setup = await tool("ask", { question: "Which adapter does the C# client need?" });
  assert.match(setup.content[0].text, /sproketto/, "a folder called C# is read");

  const big = await tool("index_github", { repo: "o/r" });
  assert.equal(big.isError, undefined, "one dropped connection doesn't lose the index");
  assert.match(big.content[0].text, /Not read: 23 files past the size of one index; 1 file over 400 KB/);
  assert.match((await tool("ask", { question: "How does it sort parcels?" })).content[0].text, /by weight/, "the README is always among the files read");
  const no = await tool("ask", { question: "Which exact port does the metrics exporter bind to?" });
  assert.match(no.content[0].text, /REFUSED[\s\S]*wasn't found in the 299 files read, not that it doesn't exist/);

  const versions = await tool("index_github", { repo: "o/versions" });
  assert.match(versions.content[0].text, /Indexed 3 files.*Not read: docs for older versions \(2\.9 and 1\.4\)/);
  const hours = (await tool("ask", { question: "When do sessions expire?" })).content[0].text;
  assert.match(hours, /12 hours/); assert.doesNotMatch(hours, /30 minutes/);

  const folder = await tool("index_folder", { path: "." });
  assert.match(folder.content[0].text, /Indexed 4000 files.*Not read: 101 files past the size of one index, mostly in api\/models\./);
  const lease = await tool("ask", { question: "When has a lease expired?" });
  assert.match(lease.content[0].text, /zorblat/, "a small folder is read before the rest of a huge one");
  assert.equal(lease.structuredContent, undefined, "an answer is sent once, not again as data");

  mkdirSync(join(tree, "retry/tests"), { recursive: true });
  writeFileSync(join(tree, "retry/watch.py"), "def watch_events(server):\n    \"\"\"Retry the watch when the server says 410.\"\"\"\n    return server.list()\n");
  writeFileSync(join(tree, "retry/tests/test_watch.py"), "def test_watch_retry_410():\n    \"\"\"Does the watch retry on a 410? The watch must retry when the watch gets a 410.\"\"\"\n    assert watch_events(fake)\n");
  await tool("index_folder", { path: "retry" });
  const code = (await tool("ask", { question: "Does the watch retry when the server says 410?" })).content[0].text;
  assert.match(code, /watch\.py/); assert.doesNotMatch(code, /test_watch/, "the code answers a question about the code");
  assert.match((await tool("ask", { question: "Which test covers the watch retry on a 410?" })).content[0].text, /test_watch/, "asked for a test, it quotes the test");
  console.log("partial-index: ok");
} finally { server.kill(); github.close(); rmSync(tree, { recursive: true, force: true }); }
