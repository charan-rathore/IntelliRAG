// The web search tool: listed only with a key, and never run without saying what for.
// node mcp/test/web-search.mjs   (no network: every call here stops before one)
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const server = fileURLToPath(new URL("../dist/intellirag-mcp.mjs", import.meta.url));
const { EXA_API_KEY: _e, TAVILY_API_KEY: _t, ...clean } = process.env;
const run = (env, ...calls) => {
  const input = calls.map(([method, params], i) => JSON.stringify({ jsonrpc: "2.0", id: i + 1, method, params })).join("\n") + "\n";
  return spawnSync(process.execPath, [server], { input, env: { ...clean, ...env }, encoding: "utf8" }).stdout.trim().split("\n").map((l) => JSON.parse(l).result);
};
const call = (args) => ["tools/call", { name: "search_web", arguments: args }];
const names = (r) => r.tools.map((t) => t.name);

const [plain, list, refused] = run({}, ["initialize", {}], ["tools/list", {}], call({ query: "x", objective: "y" }));
assert.ok(!names(list).includes("search_web"), "not offered without a key");
assert.ok(!plain.instructions.includes("search_web"));
assert.equal(refused.isError, true);
assert.match(refused.content[0].text, /EXA_API_KEY/);

const [told, offered, aimless] = run({ EXA_API_KEY: "test" }, ["initialize", {}], ["tools/list", {}], call({ query: "x" }));
assert.match(told.instructions, /call search_web/);
const tool = offered.tools.find((t) => t.name === "search_web");
assert.match(tool.description, /with Exa/);
assert.deepEqual(tool.inputSchema.required, ["query", "objective"]);
assert.equal(aimless.isError, true, "a query without a goal is sent back");
console.log("web search tool: ok");
