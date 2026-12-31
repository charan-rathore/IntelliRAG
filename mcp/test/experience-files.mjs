// Two folders whose paths differ only in punctuation keep separate memories,
// and a memory kept under the old file name is still read.
// node mcp/test/experience-files.mjs   (no network; builds fixtures in tmp)
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const tmp = mkdtempSync(join(tmpdir(), "intellirag-memory-"));
const home = join(tmp, "home");
const folders = [join(tmp, "a", "b"), join(tmp, "a_b")];
for (const f of folders) {
  mkdirSync(f, { recursive: true });
  writeFileSync(join(f, "readme.md"), "# Queue\n\nPause the queue with pause(). Resume it with start().\n");
}

async function vote(folder, question = "How do I pause the queue?") {
  const server = spawn(process.execPath, [fileURLToPath(new URL("../dist/intellirag-mcp.mjs", import.meta.url))], { cwd: tmp, stdio: ["pipe", "pipe", "inherit"], env: { ...process.env, INTELLIRAG_DATA: "1", INTELLIRAG_MCP_ROOT: tmp, INTELLIRAG_HOME: home } });
  let buf = "", next = 1;
  const waiting = new Map();
  server.stdout.on("data", (d) => {
    buf += d;
    for (let i; (i = buf.indexOf("\n")) >= 0; buf = buf.slice(i + 1)) { const m = JSON.parse(buf.slice(0, i)); waiting.get(m.id)?.(m); }
  });
  const rpc = (method, params) => new Promise((res) => { const id = next++; waiting.set(id, res); server.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n"); });
  const tool = async (name, args) => (await rpc("tools/call", { name, arguments: args })).result;
  try {
    await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "memory", version: "0" } });
    const corpus = (await tool("index_folder", { path: folder })).structuredContent.result.corpus;
    const answer = (await tool("ask", { corpus, question, session: "s" })).structuredContent.result;
    const marked = await tool("feedback", { corpus, session: "s", ref: answer.passages[0].ref, helpful: true });
    assert.equal(marked.isError, undefined, marked.content[0].text);
  } finally { server.kill(); }
}
const files = () => readdirSync(home).filter((f) => f.startsWith("experience-")).sort();
const size = (f) => readFileSync(join(home, f), "utf8").length;

try {
  await vote(folders[0]);
  assert.equal(files().length, 1);
  const [first] = files(), before = readFileSync(join(home, first), "utf8");
  await vote(folders[1]);
  assert.equal(files().length, 2, "each folder has its own memory");
  assert.equal(readFileSync(join(home, first), "utf8"), before, "the second folder leaves the first one's memory alone");

  // A memory from before the hash was added carries on.
  const old = first.replace(/-[0-9a-f]{10}\.json$/, ".json");
  renameSync(join(home, first), join(home, old));
  await vote(folders[0], "How do I resume the queue?");
  assert.ok(files().includes(first), "written under the new name");
  assert.ok(size(first) > size(old), "what was learned before is still there, plus the new vote");
  console.log("mcp experience files: ok");
} finally { rmSync(tmp, { recursive: true, force: true }); }
