import assert from "node:assert/strict";
import test from "node:test";
import { forget, handleIssuesRequest, handleLeadsRequest } from "./issue-scout.server";

type Call = { path: string };
const realFetch = globalThis.fetch;

function stubGithub(routes: Record<string, () => Response>): Call[] {
  const calls: Call[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    const path = url.replace("https://api.github.com", "");
    calls.push({ path });
    const match = Object.keys(routes)
      .sort((a, b) => b.length - a.length)
      .find((prefix) => path.startsWith(prefix));
    if (!match) return new Response("{}", { status: 404, headers: { "content-type": "application/json" } });
    return routes[match]!();
  }) as typeof fetch;
  return calls;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

test.afterEach(() => {
  forget();
  globalThis.fetch = realFetch;
});

test("a private repository is refused and nothing is read from it", async () => {
  const calls = stubGithub({
    "/repos/owner/private-repo": () => json({ private: true, visibility: "private", default_branch: "main" }),
  });

  const response = await handleIssuesRequest(
    new Request("https://intellirag.example/api/issues?repo=owner/private-repo"),
  );

  assert.equal(response.status, 404);
  assert.match((await response.json()).error, /doesn't exist or isn't public/);
  assert.equal(
    calls.some((c) => c.path.includes("/issues")),
    false,
    "the route read issues from a repository it had not established as public",
  );
  assert.doesNotMatch(response.headers.get("cache-control") ?? "", /public/);
});

test("a public repository answers, and the answer is not publicly cacheable", async () => {
  stubGithub({
    "/repos/owner/public-repo": () => json({ private: false, visibility: "public", default_branch: "main" }),
    "/repos/owner/public-repo/issues": () => json([]),
    "/repos/owner/public-repo/languages": () => json({ TypeScript: 1 }),
    "/repos/owner/public-repo/git/trees": () => json({ tree: [] }),
  });

  const response = await handleIssuesRequest(
    new Request("https://intellirag.example/api/issues?repo=owner/public-repo"),
  );

  const body = await response.text();
  assert.equal(response.status, 200, body);
  assert.equal(response.headers.get("cache-control"), "no-store");
});

test("a missing repository is answered as not found rather than as a server error", async () => {
  stubGithub({});
  const response = await handleIssuesRequest(new Request("https://intellirag.example/api/issues?repo=nobody/nothing"));
  assert.equal(response.status, 404);
});

test("a repository reply that doesn't say it is public is treated as private", async () => {
  const calls = stubGithub({
    "/repos/owner/odd": () => json({ default_branch: "main" }),
  });
  const response = await handleIssuesRequest(new Request("https://intellirag.example/api/issues?repo=owner/odd"));
  assert.equal(response.status, 404);
  assert.equal(calls.some((c) => c.path.includes("/issues")), false);
  assert.equal(response.headers.get("cache-control"), "no-store");
});

test("a rate limit on the visibility check is reported as a rate limit, not as a private repo", async () => {
  stubGithub({ "/repos/owner/busy": () => json({ message: "rate limited" }, 403) });
  const response = await handleIssuesRequest(new Request("https://intellirag.example/api/issues?repo=owner/busy"));
  assert.equal(response.status, 502);
  assert.match((await response.json()).error, /rate limit/);
});

const rawIssue = (n: number) => ({
  number: n,
  title: `Bug ${n}: crash when parsing config`,
  body: "Steps:\n1. run it\n\nExpected: works\nActual: crash",
  html_url: `https://github.com/owner/busy-repo/issues/${n}`,
  labels: ["bug"],
  comments: 2,
  created_at: "2026-11-01T00:00:00Z",
  updated_at: "2026-12-01T00:00:00Z",
});

function publicRepoWith(issueCount: number, commentReply: (n: number) => Response) {
  const routes: Record<string, () => Response> = {
    "/repos/owner/busy-repo": () => json({ private: false, visibility: "public", default_branch: "main" }),
    "/repos/owner/busy-repo/issues?": () => json(Array.from({ length: issueCount }, (_, i) => rawIssue(i + 1))),
    "/repos/owner/busy-repo/languages": () => json({ TypeScript: 1 }),
    "/repos/owner/busy-repo/git/trees": () => json({ tree: [] }),
  };
  for (let n = 1; n <= issueCount; n += 1) {
    routes[`/repos/owner/busy-repo/issues/${n}/comments`] = () => commentReply(n);
  }
  return stubGithub(routes);
}

test("every returned pick had its comment thread read, even past the first batch of 8", async () => {
  const calls = publicRepoWith(12, () => json([{ body: "same here" }]));
  const response = await handleIssuesRequest(
    new Request("https://intellirag.example/api/issues?repo=owner/busy-repo&limit=10"),
  );
  const body = await response.json();
  assert.equal(response.status, 200, JSON.stringify(body));
  assert.equal(body.picks.length, 10);
  for (const pick of body.picks) {
    assert.ok(
      calls.some((c) => c.path.startsWith(`/repos/owner/busy-repo/issues/${pick.number}/comments`)),
      `issue #${pick.number} was returned without its comments being read`,
    );
  }
});

test("an issue whose comments couldn't be fetched is left out, not treated as having none", async () => {
  publicRepoWith(3, (n) => (n === 2 ? json({ message: "boom" }, 500) : json([])));
  const response = await handleIssuesRequest(
    new Request("https://intellirag.example/api/issues?repo=owner/busy-repo&limit=5"),
  );
  const body = await response.json();
  assert.equal(response.status, 200, JSON.stringify(body));
  assert.deepEqual(body.picks.map((p: { number: number }) => p.number).sort(), [1, 3]);
  assert.ok(body.notes.some((n: string) => /Couldn't read the comments/.test(n)));
});

test("once GitHub's allowance is used up, it stops asking and says so, instead of offering whatever was left", async () => {
  const calls = publicRepoWith(40, () => json({ message: "API rate limit exceeded" }, 429));
  const response = await handleIssuesRequest(new Request("https://intellirag.example/api/issues?repo=owner/busy-repo&limit=6"));
  const body = await response.json();
  assert.equal(body.code, "rate_limited", JSON.stringify(body));
  const asked = calls.filter((c) => /\/comments/.test(c.path)).length;
  assert.ok(asked <= 14, `asked for ${asked} threads after being told to stop`);
});

const raw = (number: number, more: object = {}) => ({ number, title: `Crash ${number}`, body: "Steps to reproduce:\n1. run it\n\nTypeError: x is not a function", html_url: `https://github.com/o/r/issues/${number}`, labels: [], comments: 0, created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-20T00:00:00Z", assignees: [], user: { login: "a" }, state: "open", ...more });
const project = (name: string, issues: () => Response) => ({
  [`/repos/o/${name}`]: () => json({ private: false, visibility: "public", default_branch: "main" }),
  [`/repos/o/${name}/issues`]: issues, [`/repos/o/${name}/languages`]: () => json({ Python: 1 }), [`/repos/o/${name}/git/trees`]: () => json({ tree: [] }),
});
const ask = (q: string) => handleIssuesRequest(new Request(`https://intellirag.example/api/issues?${q}`), {});

test("a link to one issue answers about that issue, even when it's closed", async () => {
  stubGithub({ ...project("one", () => json([raw(1), raw(2)])), "/repos/o/one/issues/9": () => json(raw(9, { state: "closed" })) });
  const body = await (await ask("repo=https://github.com/o/one/issues/9")).json();
  assert.deepEqual(body.picks.map((p: { number: number }) => p.number), [9]);
  assert.match(body.notes.join(" "), /#9 is already closed/);
});

test("a link to a pull request says so and ranks the project's issues", async () => {
  stubGithub({ ...project("pr", () => json([raw(1)])), "/repos/o/pr/issues/7": () => json(raw(7, { pull_request: {} })) });
  const body = await (await ask("repo=o/pr/issues/7")).json();
  assert.deepEqual(body.picks.map((p: { number: number }) => p.number), [1]);
  assert.match(body.notes.join(" "), /#7 is a pull request/);
});

test("an archived project says nobody can merge there", async () => {
  stubGithub({ ...project("old", () => json([raw(1)])), "/repos/o/old": () => json({ private: false, visibility: "public", default_branch: "main", archived: true }) });
  assert.match((await (await ask("repo=o/old")).json()).notes.join(" "), /archived/);
});

test("a recent answer is reused, and served late when GitHub stops answering", async (t) => {
  const calls = stubGithub(project("busy", () => json([raw(1)])));
  await ask("repo=o/busy"); const spent = calls.length;
  await ask("repo=O/Busy"); assert.equal(calls.length, spent, "asked GitHub again within minutes");
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() + 3 * 3_600_000 });
  stubGithub({ "/repos/o/busy": () => json({ message: "API rate limit exceeded" }, 403) });
  const late = await (await ask("repo=o/busy")).json();
  assert.equal(late.picks.length, 1); assert.match(late.notes[0], /3 hours ago/);
  const never = await ask("repo=o/unseen"); assert.equal(never.status, 404);
});

test("the limit is named, so the page can carry on from the visitor's own allowance", async () => {
  stubGithub({ "/repos/o/limited": () => json({ message: "API rate limit exceeded" }, 403) });
  const res = await ask("repo=o/limited");
  assert.equal(res.status, 502); assert.equal((await res.json()).code, "rate_limited");
});

test("asking which files refuses anything that isn't a short list of issues", async () => {
  const post = (body: string) => handleLeadsRequest(new Request("https://intellirag.example/api/issues", { method: "POST", body }));
  stubGithub({});
  for (const bad of ["", "{", "{}", JSON.stringify({ repo: "o/r", branch: "main", asks: Array(11).fill({}) }), JSON.stringify({ repo: "../x", branch: "main", asks: [] }), "x".repeat(400_001)]) assert.equal((await post(bad)).status, 400, bad.slice(0, 40));
  const ok = await post(JSON.stringify({ repo: "o/r", branch: "main", asks: [{ title: "t", body: null, named: [null, { path: 3 }] }] }));
  assert.equal(ok.status, 200); assert.equal((await ok.json()).leads, null);
});

test("an issue the project's own rule would get closed is not a pick, and the code is fetched once, early", async () => {
  const issue = (number: number, labels: string[]) => ({ number, title: `Crash in part ${number}`, body: "It crashes on start.", html_url: `https://github.com/rule/repo/issues/${number}`, labels, comments: 0, created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-20T00:00:00Z", user: { login: "a" } });
  const calls = stubGithub({
    "/repos/rule/repo": () => json({ private: false, visibility: "public", default_branch: "main" }),
    "/repos/rule/repo/issues": () => json([issue(1, ["bug", "triage:needs-repro", "good first issue"]), issue(2, ["bug"])]),
    "/repos/rule/repo/languages": () => json({ Go: 1 }),
    "/repos/rule/repo/git/trees": () => json({ tree: [{ path: "CONTRIBUTING.md", type: "blob" }] }),
    "https://raw.githubusercontent.com/rule/repo/main/CONTRIBUTING.md": () => new Response("A PR that links an issue with a `triage` or `triage:*` label is closed automatically."),
  });

  const body = (await (await handleIssuesRequest(new Request("https://intellirag.example/api/issues?repo=rule/repo&first=1"), {})).json()) as { picks: Array<{ number: number; pickable: boolean; reasons: Array<{ text: string }> }> };

  assert.equal(body.picks[0]!.number, 2, "the free issue comes first, though the other is marked for newcomers");
  const barred = body.picks.find((p) => p.number === 1);
  assert.ok(!barred || (!barred.pickable && barred.reasons.some((r) => /closes pull requests for those/.test(r.text))));

  const code = calls.findIndex((c) => c.path.includes("codeload.github.com"));
  assert.ok(code >= 0 && code < calls.findIndex((c) => c.path.includes("raw.githubusercontent.com")), "the archive is asked for before the slower reads");
  assert.ok(!calls.some((c) => c.path.includes("/contents/")), "and a file never costs one of the hour's requests");
});

test("every open issue comes back sorted, with the critical ones first and why", async () => {
  stubGithub(project("map", () => json([
    raw(1, { title: "Add dark mode", labels: [{ name: "enhancement" }], reactions: { total_count: 40 } }),
    raw(2, { title: "Exporter silently drops rows over 1 MB" }),
    raw(3, { title: "Button is two pixels off", labels: [{ name: "bug" }] }),
    raw(4, { title: "Server crashes on an empty header" }),
    raw(5, { title: "fix: crash on an empty header", pull_request: {}, body: "Fixes #4" }),
  ])));
  const body = await (await ask("repo=o/map")).json();
  assert.deepEqual(body.all.map((i: { number: number }) => i.number), [2, 4, 1, 3]);
  assert.match(body.all[0].critical.because, /“silently drops”: it can lose or damage data/);
  assert.match(body.all[1].held, /#5 is already open/);
  assert.equal(body.all[2].critical, null);
});

test("opening a second issue reads nothing twice: not the project, and not its thread", async () => {
  const calls = stubGithub({ ...project("shelf", () => json([raw(1), raw(2, { comments: 1 })])), "/repos/o/shelf/issues/2/comments": () => json([{ body: "I'm working on this", created_at: new Date().toISOString(), user: { login: "sam" } }]) });
  await ask("repo=o/shelf&limit=1");
  const api = () => calls.filter((c) => c.path.startsWith("/repos/")).length, before = api(), body = await (await ask("repo=o/shelf/issues/2")).json();
  assert.equal(body.picks[0].pickable, false);
  assert.deepEqual(body.all, []);
  assert.equal(api() - before, 0);
});

test("a small project's threads come in one request, and only a whole thread counts as read", async () => {
  const say = (n: number, body: string) => ({ body, created_at: "2026-12-20T00:00:00Z", author_association: "NONE", user: { login: "sam" }, issue_url: `https://api.github.com/repos/o/small/issues/${n}` });
  const calls = stubGithub({ ...project("small", () => json([raw(1, { comments: 1 }), raw(2, { comments: 1 }), raw(3, { comments: 1 }), raw(4, { comments: 2 })])),
    "/repos/o/small/issues/comments": () => json([say(1, "I'm working on this"), say(2, "Same here on Linux"), say(3, "Same here"), say(4, "Same here too")]),
    "/repos/o/small/issues/4/comments": () => json([say(4, "I'll take this one"), say(4, "Same here too")]) });
  const body = await (await ask("repo=o/small")).json(), of = (n: number) => body.picks.find((p: { number: number }) => p.number === n);
  assert.deepEqual(calls.map((c) => c.path).filter((p) => /issues\/(?:\d+\/)?comments/.test(p)).map((p) => p.split("?")[0]), ["/repos/o/small/issues/comments", "/repos/o/small/issues/4/comments"]);
  assert.equal(of(2).pickable, true);
  for (const n of [1, 4]) assert.ok(!of(n)?.pickable, `#${n} is taken, whichever way its thread was read`);
  assert.ok(Date.now() - Date.parse(body.readAt) < 5_000);
});
