import assert from "node:assert/strict";
import test from "node:test";
import { GithubApiError, githubApi } from "./github";
import { handleIssuesRequest } from "./issue-scout.server";

const realFetch = globalThis.fetch, realTimeout = AbortSignal.timeout;
// AbortSignal's own timer doesn't keep Node running, and nothing else here does.
let awake: ReturnType<typeof setInterval>;
test.beforeEach(() => { awake = setInterval(() => {}, 50); });
test.afterEach(() => { clearInterval(awake); globalThis.fetch = realFetch; AbortSignal.timeout = realTimeout; });

/** A server that takes the request and never answers. */
const never = (init?: RequestInit) => new Promise<Response>((_, reject) => init?.signal?.addEventListener("abort", () => reject(init.signal!.reason as Error)));
const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });

test("a stuck request is tried once more", async () => {
  let calls = 0;
  globalThis.fetch = ((_: unknown, init?: RequestInit) => (++calls === 1 ? never(init) : Promise.resolve(json({ ok: true })))) as typeof fetch;
  assert.deepEqual(await githubApi("/x", undefined, 20), { ok: true });
  assert.equal(calls, 2);
});

test("a request stuck twice fails as 504 instead of hanging", async () => {
  let calls = 0;
  globalThis.fetch = ((_: unknown, init?: RequestInit) => { calls++; return never(init); }) as typeof fetch;
  await assert.rejects(githubApi("/x", undefined, 20), (e) => e instanceof GithubApiError && e.status === 504);
  assert.equal(calls, 2);
});

test("an ordinary failure isn't retried", async () => {
  let calls = 0;
  globalThis.fetch = (() => { calls++; return Promise.resolve(new Response("{}", { status: 404 })); }) as typeof fetch;
  await assert.rejects(githubApi("/x"), (e) => e instanceof GithubApiError && e.status === 404);
  assert.equal(calls, 1);
});

const issue = { number: 1, title: "Crash on start", body: "It crashes", html_url: "u", labels: ["bug"], comments: 0, created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-20T00:00:00Z", user: { login: "a" } };
const github = (stuck: RegExp) => ((input: unknown, init?: RequestInit) => {
  const path = String(input).replace("https://api.github.com", "");
  if (stuck.test(path)) return never(init);
  if (/\/issues\?/.test(path)) return Promise.resolve(json([issue]));
  if (/\/git\/trees/.test(path)) return Promise.resolve(json({ tree: [] }));
  if (/^\/repos\/[^/]+\/[^/]+$/.test(path)) return Promise.resolve(json({ private: false, visibility: "public", default_branch: "main" }));
  return Promise.resolve(new Response("{}", { status: 404 }));
}) as typeof fetch;

test("the issue finder still answers when a part it can do without is stuck, and says so when it can't", async () => {
  AbortSignal.timeout = (() => realTimeout.call(AbortSignal, 20)) as typeof AbortSignal.timeout;
  globalThis.fetch = github(/\/languages/);
  const ok = await handleIssuesRequest(new Request("https://x.example/api/issues?repo=wait/one"), {});
  assert.equal(ok.status, 200);
  assert.equal(((await ok.json()) as { picks: unknown[] }).picks.length, 1);

  globalThis.fetch = github(/\/issues\?/);
  const slow = await handleIssuesRequest(new Request("https://x.example/api/issues?repo=wait/two"), {});
  assert.equal(slow.status, 502);
  assert.match(((await slow.json()) as { error: string }).error, /took too long/);
});

test("told when to come back, it doesn't ask again before then", async () => {
  const { reopen } = await import("./github"); let calls = 0; reopen();
  globalThis.fetch = (() => { calls++; return Promise.resolve(new Response("{}", { status: 403, headers: { "retry-after": "60" } })); }) as typeof fetch;
  try {
    for (let i = 0; i < 3; i++) await assert.rejects(githubApi("/search/issues?q=a"), (e) => e instanceof GithubApiError && e.status === 403);
    assert.equal(calls, 1, "search is shut"); await assert.rejects(githubApi("/repos/a/b")); assert.equal(calls, 2, "the rest has a limit of its own");
    reopen(); globalThis.fetch = (() => { calls++; return Promise.resolve(new Response("{}", { status: 403 })); }) as typeof fetch;
    for (let i = 0; i < 2; i++) await assert.rejects(githubApi("/repos/a/b")); assert.equal(calls, 4, "a no without a time isn't a limit");
  } finally { reopen(); }
});
