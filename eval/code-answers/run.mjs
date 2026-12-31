// Which file does `ask` quote for a question about code? Runs the MCP server
// over local clones: node eval/code-answers/run.mjs <folder with the clones>
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const clones = process.argv[2], server = process.argv[3] ?? fileURLToPath(new URL("../../mcp/dist/intellirag-mcp.mjs", import.meta.url));
const cases = JSON.parse(readFileSync(new URL("./cases.json", import.meta.url), "utf8"));
let first = 0, any = 0, all = 0, chars = 0, whole = 0;
for (const [repo, asks] of Object.entries(cases)) {
  const root = join(clones, repo.split("/")[1]);
  const p = spawn(process.execPath, [server], { cwd: root, stdio: ["pipe", "pipe", "inherit"], env: { ...process.env, INTELLIRAG_HOME: mkdtempSync(join(tmpdir(), "ir-")) } });
  const waiting = new Map(); let n = 0;
  createInterface({ input: p.stdout }).on("line", (l) => { const m = JSON.parse(l); waiting.get(m.id)?.(m.result); });
  const tool = (name, args) => new Promise((r) => { waiting.set(++n, r); p.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: n, method: "tools/call", params: { name, arguments: args } }) + "\n"); });
  await tool("index_folder", { path: "." });
  for (const [question, right] of asks) {
    const text = (await tool("ask", { question })).content[0].text;
    const files = [...text.matchAll(/^\[[^\]]+#\d+\] (\S+)/gm)].map((m) => m[1]);
    const good = (f) => right.includes(f);
    all++; first += good(files[0] ?? ""); any += files.some(good); chars += text.length;
    for (const f of new Set(files)) whole += readFileSync(join(root, f), "utf8").length;
    console.log(good(files[0] ?? "") ? "first" : files.some(good) ? "later" : "MISS ", question, "->", [...new Set(files)].join(", ") || "refused");
  }
  p.kill();
}
console.log(`\nright file first ${first}/${all}, anywhere ${any}/${all}. An answer is ${Math.round(chars / all).toLocaleString("en")} characters; the files it quotes are ${Math.round(whole / all).toLocaleString("en")}.`);
