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
