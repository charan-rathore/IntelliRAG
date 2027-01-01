import assert from "node:assert/strict";
import { test } from "node:test";
import { handleMcp } from "./mcp.server";
import { jevHeader } from "./rag/issue-scout.server";
import { fitOf, fitSays, worthOfFit } from "./rag/jev-fit";
import type { Jev } from "./jev";

const post = (body: unknown, headers: Record<string, string> = {}) => handleMcp(new Request("https://x.dev/mcp", { method: "POST", headers, body: typeof body === "string" ? body : JSON.stringify(body) }));
const call = async (name: string, args: unknown) => ((await (await post({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } })).json()) as any).result;

test("it opens the way the protocol says", async () => {
  const r = (await (await post({ jsonrpc: "2.0", id: 0, method: "initialize", params: { protocolVersion: "2025-11-25" } })).json()) as any;
  assert.equal(r.id, 0); assert.equal(r.result.protocolVersion, "2025-11-25");
  assert.equal(((await (await post({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "1999-01-01" } })).json()) as any).result.protocolVersion, "2025-06-18");
  const told = await post({ jsonrpc: "2.0", method: "notifications/initialized" }); assert.equal(told.status, 202); assert.equal(await told.text(), "");
});
test("every tool says that it only reads, and what it needs", async () => {
  const { result } = (await (await post({ jsonrpc: "2.0", id: 1, method: "tools/list" })).json()) as any;
  assert.deepEqual(result.tools.map((t: any) => t.name), ["find_issue", "will_it_land", "ask_repo", "which_test", "check_pull_request", "sort_pull_requests"]);
  for (const t of result.tools) { assert.equal(t.annotations.readOnlyHint, true); assert.match(t.description, /^Use this /); for (const r of t.inputSchema.required) assert.ok(t.inputSchema.properties[r]); }
});
test("nonsense gets an answer, never a crash", async () => {
  assert.equal((await post("{")).status, 400); assert.equal((await post([])).status, 400); assert.equal((await post("null")).status, 200);
  assert.equal((await post("x".repeat(70_000))).status, 413);
  assert.equal((await handleMcp(new Request("https://x.dev/mcp"))).status, 405);
  assert.equal((await handleMcp(new Request("https://x.dev/mcp", { method: "OPTIONS" }))).status, 204);
  assert.equal(((await (await post({ jsonrpc: "2.0", id: 1, method: "rm" })).json()) as any).error.code, -32601);
  for (const [name, args] of [["find_issue", {}], ["find_issue", { repo: 7 }], ["will_it_land", {}], ["will_it_land", { repos: [7] }], ["will_it_land", { repos: ["a/b", "c/d", "e/f", "g/h"] }], ["ask_repo", { repo: "a/b", question: "?" }], ["which_test", { repo: "a/b" }], ["which_test", { repo: "a/b", path: "src" }], ["check_pull_request", { pull: "x" }], ["sort_pull_requests", null], ["nope", {}]] as const) {
    const r = await call(name, args); assert.equal(r.isError, true, name); assert.doesNotMatch(r.content[0].text, /undefined|TypeError|at /);
  }
});
test("a private project reads as one that isn't there", async () => {
  const real = globalThis.fetch, seen: string[] = [];
  globalThis.fetch = (async (u: any) => { seen.push(String(u)); return Response.json({ private: true, visibility: "private" }); }) as typeof fetch;
  try { for (const [n, a] of [["check_pull_request", { pull: "o/r#1" }], ["sort_pull_requests", { repo: "o/r" }], ["will_it_land", { repos: ["o/r"] }], ["which_test", { repo: "o/r", path: "a/b.py" }]] as const) assert.match((await call(n, a)).content[0].text, /nothing public/); }
  finally { globalThis.fetch = real; }
  assert.equal(seen.length, 4, "it stopped at the first look");
});

const issue = { number: 1, title: "Crash on empty input", body: "Call f('')", labels: ["bug"] }, person = { likes: "typing", languages: ["Python"], merged: [] };
const jev = (answers: object, seen: any[] = []): Jev => ({ key: "k".repeat(20), fetch: (async (_u: any, i: any) => { seen.push(JSON.parse(i.body)); return Response.json({ answers }); }) as typeof fetch });
test("a second opinion says how likely, and that it's one", async () => {
  const f = await fitOf(jev({ clear: { noul: 0.8 }, suits: { noul: 0.7 }, size: { choice: "small", probabilities: { small: 0.9 } } }), issue, person);
  assert.deepEqual(f, { clear: 0.8, suits: 0.7, size: "small" }); assert.match(fitSays(f).join(" "), /70% likely.*80% likely.*few lines/);
  assert.ok(worthOfFit(f) > worthOfFit({ clear: 0.2, suits: 0.7, size: "large" }));
});
test("knowing nothing about you, it isn't asked if it suits you", async () => {
  const seen: any[] = []; await fitOf(jev({}, seen), issue, { likes: "", languages: [], merged: [] });
  assert.deepEqual(Object.keys(seen[0].questions), ["clear", "size"]); assert.equal(seen[0].state.person, undefined);
});
test("the key comes in a header, and only for the maker's own address", () => {
  const at = (h: Record<string, string>) => jevHeader(new Request("https://x.dev/api/issues", { headers: h }));
  assert.equal(at({}), null); assert.equal(at({ "x-jev-key": "short" }), null); assert.equal(at({ "x-jev-key": "has a space in it" }), null);
  assert.equal(at({ "x-jev-key": "k".repeat(30), "x-jev-url": "https://evil.example" })!.url, undefined);
});

test("the owner's key is for everybody only when the owner says so", async () => {
  const { sharedJev } = await import("./rag/issue-scout.server"), key = { TYPESAFE_API_KEY: "k".repeat(30) };
  assert.equal(sharedJev(key), null); assert.equal(sharedJev({ ...key, VERCEL_ENV: "production" }), null);
  assert.equal(sharedJev({ ...key, JEV_FOR_EVERYONE: "1" })!.key, "k".repeat(30)); assert.equal(sharedJev({ JEV_FOR_EVERYONE: "1" }), null);
});
