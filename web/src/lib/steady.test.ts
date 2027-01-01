import assert from "node:assert/strict";
import { test } from "node:test";
import { forgetVisitors, gate, PER_MINUTE, slowDown, tooMany } from "./limits.server";
import { fileText, forgetSeen, githubApi, githubThreads, reopen } from "./rag/github";
import { rankSuggestions } from "./rag/suggested-questions-memory";
import { changes, headersFor, sealed } from "./security-headers";

const from = (ip: string | null, path = "/api/issues?repo=a/b", more: Record<string, string> = {}) => new Request(`https://x.dev${path}`, { headers: { ...(ip ? { "x-vercel-forwarded-for": ip } : {}), ...more } });

test("one address can't use up the minute for everybody", () => {
  forgetVisitors(); const env = { VERCEL: "1" };
  for (let i = 0; i < PER_MINUTE.api; i++) assert.equal(tooMany(from("1.1.1.1"), env, 1000), 0);
  assert.equal(tooMany(from("1.1.1.1"), env, 31_000), 30);
  assert.equal(tooMany(from("2.2.2.2"), env, 31_000), 0, "somebody else goes on");
  assert.equal(tooMany(from("1.1.1.1", "/issues"), env, 31_000), 0, "pages are never held back");
  assert.equal(tooMany(from("1.1.1.1", "/mcp"), env, 31_000), 0, "and an agent has a count of its own");
  assert.equal(tooMany(from("1.1.1.1"), env, 61_001), 0, "a minute later it's over");
});
test("a header a visitor can write doesn't change who they are", () => {
  forgetVisitors(); const env = { VERCEL: "1" };
  for (let i = 0; i < PER_MINUTE.api; i++) tooMany(from("3.3.3.3", "/api/web", { "x-forwarded-for": `9.9.9.${i}`, "x-real-ip": `8.8.8.${i}` }), env, 0);
  assert.ok(tooMany(from("3.3.3.3", "/api/web", { "x-forwarded-for": "7.7.7.7" }), env, 1) > 0);
  assert.equal(tooMany(from("3.3.3.3"), {}, 1), 0, "and your own machine has no limit");
  assert.equal(slowDown(3).headers.get("retry-after"), "3");
});
test("a flood of addresses doesn't fill the memory", () => {
  forgetVisitors(); const began = Date.now();
  for (let i = 0; i < 30_000; i++) tooMany(from(`10.${i >> 16}.${(i >> 8) & 255}.${i & 255}`), { VERCEL: "1" }, i);
  assert.ok(Date.now() - began < 5_000);
});

test("the heavy work waits its turn, and gives its place back once", async () => {
  const turn = gate(2, 2), a = await turn(50), b = await turn(50);
  const c = turn(1_000), late = turn(20);
  assert.equal(await turn(50), null, "the line is full");
  assert.equal(await late, null, "waited long enough");
  a!(); a!();
  const next = await c; assert.ok(next);
  assert.equal(await turn(10), null, "giving back twice doesn't make room for two");
  next!(); b!(); assert.ok(await turn(10));
});

test("a page everybody shares allows its own scripts by their contents, and nobody else's", async () => {
  const nonce = "bm9uY2U=", page = `<html><script nonce="${nonce}">start()</script><script nonce="${nonce}" type="module" src="/a.js"></script><p>README: <script>steal()</script></p></html>`;
  const { html, scripts } = await sealed(page, nonce);
  assert.deepEqual(scripts, [Buffer.from(await crypto.subtle.digest("SHA-256", Buffer.from("start()"))).toString("base64")]);
  assert.ok(!html.includes(nonce), "the number isn't kept in a page others will get");
  const csp = headersFor({ page: true, nonce, scripts })["Content-Security-Policy"]!;
  assert.match(csp, /script-src 'self' 'sha256-[^']+';/); assert.ok(!csp.includes("nonce-") && !/script-src[^;]*unsafe-inline/.test(csp));
  assert.ok(changes("/lab") && changes("/sources/x") && !changes("/issues") && !changes("/labs/kit"));
});

test("asked again, GitHub is told what we have, and one token never gets another's answer", async (t) => {
  forgetSeen(); reopen(); const sent: Array<string | null> = [];
  t.mock.method(globalThis, "fetch", async (_: string, o: { headers: Record<string, string> }) => {
    sent.push(o.headers["If-None-Match"] ?? null);
    return o.headers["If-None-Match"] ? new Response(null, { status: 304 }) : Response.json({ list: [1] }, { headers: { etag: '"v1"' } });
  });
  const one = await githubApi<{ list: number[] }>("/repos/a/b", "one"); one.list.push(2);
  assert.deepEqual(await githubApi("/repos/a/b", "one"), { list: [1] }, "what a caller changed isn't kept");
  await githubApi("/repos/a/b", "two"); await githubApi("/repos/a/b");
  assert.deepEqual(sent, [null, '"v1"', null, null]);
});
test("a file comes without a token, and a missing one isn't the same as one that couldn't be read", async (t) => {
  let status = 200; const asked: Array<{ url: string; auth: boolean }> = [];
  t.mock.method(globalThis, "fetch", async (url: string, o?: { headers?: Record<string, string> }) => { asked.push({ url, auth: Boolean(o?.headers?.Authorization) }); return new Response("hi", { status }); });
  assert.equal(await fileText("a", "b", "main", "docs/my file.md"), "hi");
  assert.deepEqual(asked, [{ url: "https://raw.githubusercontent.com/a/b/main/docs/my%20file.md", auth: false }]);
  status = 404; assert.equal(await fileText("a", "b", "main", "x"), "");
  status = 429; assert.equal(await fileText("a", "b", "main", "x"), null);
});
test("twenty threads take one request", async (t) => {
  let n = 0;
  t.mock.method(globalThis, "fetch", async (_: string, o: { body: string }) => {
    n++; const q = JSON.parse(o.body) as { query: string; variables: object };
    assert.deepEqual(q.variables, { o: "a", r: 'b"){x' }, "a name can't become part of the question");
    return Response.json({ data: { repository: { i7: { comments: { nodes: [{ body: "mine", createdAt: "2026-01-01", authorAssociation: "MEMBER", author: null }] } }, i8: null } } });
  });
  assert.deepEqual(await githubThreads("a", 'b"){x', [7, 8, Number.NaN], "t"), [[7, [{ body: "mine", created_at: "2026-01-01", author_association: "MEMBER", user: null }]]]);
  assert.equal(n, 1);
});
test("suggested questions sort when the database hands over dates", () => {
  const q = (id: string, day: number) => ({ id, question: id, score: 1, createdAt: new Date(Date.UTC(2026, 0, day)) }) as unknown as Parameters<typeof rankSuggestions>[0][number];
  assert.doesNotThrow(() => rankSuggestions([q("a", 1), q("b", 2)], 5));
});
