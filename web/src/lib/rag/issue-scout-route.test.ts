import assert from "node:assert/strict";
import test from "node:test";
import { handleIssuesRequest } from "./issue-scout.server";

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
