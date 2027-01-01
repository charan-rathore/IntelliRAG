// index_folder is confined to INTELLIRAG_MCP_ROOT: a path outside it, or a
// symlink inside it pointing outside, is refused rather than walked.
// node mcp/test/folder-root.mjs   (no network; builds a fixture in tmp)
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const tmp = mkdtempSync(join(tmpdir(), "intellirag-root-"));
const root = join(tmp, "root");
const outside = join(tmp, "outside");
mkdirSync(join(root, "sub"), { recursive: true });
mkdirSync(outside, { recursive: true });
writeFileSync(join(root, "a.md"), "# A\n\nThe root document.\n");
writeFileSync(join(root, "sub", "b.md"), "# B\n\nA nested document.\n");
writeFileSync(join(root, "sub", "c.py"), "def c():\n    return 1\n");
writeFileSync(join(outside, "secret.md"), "# Secret\n\nThis is outside the root and must never be indexed.\n");
symlinkSync(outside, join(root, "link"));
symlinkSync(join(outside, "secret.md"), join(root, "leak.md"));

const server = spawn(process.execPath, [fileURLToPath(new URL("../dist/intellirag-mcp.mjs", import.meta.url))], {
  cwd: root,
  stdio: ["pipe", "pipe", "inherit"],
  env: { ...process.env, INTELLIRAG_DATA: "1", INTELLIRAG_MCP_ROOT: root, INTELLIRAG_HOME: join(tmp, "home") },
});
let buf = "";
const waiting = new Map();
server.stdout.on("data", (d) => {
  buf += d;
  let i;
  while ((i = buf.indexOf("\n")) >= 0) {
    const line = buf.slice(0, i);
    buf = buf.slice(i + 1);
    const msg = JSON.parse(line);
    waiting.get(msg.id)?.(msg);
    waiting.delete(msg.id);
  }
});
let next = 1;
const rpc = (method, params) => new Promise((res) => { const id = next++; waiting.set(id, res); server.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n"); });
const tool = async (name, args) => (await rpc("tools/call", { name, arguments: args })).result;

try {
  await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "folder-root", version: "0" } });
  server.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");

  for (const path of ["..", "/etc", outside, "link"]) {
    const r = await tool("index_folder", { path });
    assert.equal(r.isError, true, `index_folder(${JSON.stringify(path)}) must be refused`);
    assert.match(r.content[0].text, /reads only inside/, `the refusal names the root: ${r.content[0].text}`);
  }

  const inside = await tool("index_folder", { path: "." });
  assert.equal(inside.isError, undefined, `the root itself indexes: ${inside.content[0].text}`);
  assert.equal(inside.structuredContent.result.files, 3, "a.md, sub/b.md and sub/c.py, and neither symlink");
  const sources = await tool("sources", {});
  assert.doesNotMatch(sources.content[0].text, /secret|leak/, "nothing from outside the root is listed");

  const sub = await tool("index_folder", { path: "sub" });
  assert.equal(sub.isError, undefined);
  assert.equal(sub.structuredContent.result.files, 2, "a normal subdirectory still indexes its own files");

  const leaked = await tool("index_folder", { path: "leak.md" });
  assert.equal(leaked.isError, true, "a file symlink out of the root is refused too");

  console.log("folder-root: all assertions passed");
} finally {
  server.kill();
  rmSync(tmp, { recursive: true, force: true });
}
