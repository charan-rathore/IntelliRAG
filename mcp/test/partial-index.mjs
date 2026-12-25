// What an index left out is said, with the files GitHub, and the network, are
// allowed to fail on. Runs the source against a stand-in for GitHub.
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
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

const server = spawn(process.execPath, ["--import", join(home, "stand-in.mjs"), fileURLToPath(new URL("../dist/intellirag-mcp.mjs", import.meta.url))], { stdio: ["pipe", "pipe", "inherit"], env: { ...process.env, INTELLIRAG_HOME: home, GITHUB_TOKEN: "" } });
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
  assert.match(no.content[0].text, /REFUSED[\s\S]*wasn't found in the 300 files read, not that it doesn't exist/);

  const versions = await tool("index_github", { repo: "o/versions" });
  assert.match(versions.content[0].text, /Indexed 3 files.*Not read: docs for older versions \(2\.9 and 1\.4\)/);
  const hours = (await tool("ask", { question: "When do sessions expire?" })).content[0].text;
  assert.match(hours, /12 hours/); assert.doesNotMatch(hours, /30 minutes/);
  console.log("partial-index: ok");
} finally { server.kill(); github.close(); }
