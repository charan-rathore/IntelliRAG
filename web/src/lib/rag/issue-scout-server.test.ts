import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { guessTestCommand, parseRepoInput, scoutRepository } from "./issue-scout.server.ts";
import { tavilySearch } from "./tavily.server.ts";

const realFetch = globalThis.fetch;
let routes: Record<string, unknown> = {};
let calls: string[] = [];

beforeEach(() => {
  calls = [];
  globalThis.fetch = (async (input: any, init?: any) => {
    const url = String(input);
    calls.push(init?.method === "POST" ? `POST ${url}` : url);
    const path = url.replace("https://api.github.com", "");
    const key = Object.keys(routes).find((k) => path.startsWith(k));
    if (!key) return new Response("not found", { status: 404 });
    const body = routes[key];
    return typeof body === "function" ? (body as (u: string, i: any) => Response)(url, init) : Response.json(body);
  }) as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

const REPORT = `### Steps to reproduce
1. Call \`parse_headers("")\`

### Expected behavior
An empty dict.

### Actual behavior
\`\`\`
File "src/httpkit/headers.py", line 41, in parse_headers
IndexError: list index out of range
\`\`\`
Python: 3.12`;

function githubFixture() {
  routes = {
    "/repos/o/r/languages": { Python: 1000 },
    "/repos/o/r/git/trees/main": {
      tree: ["pyproject.toml", "src/httpkit/headers.py", "src/httpkit/client.py", "tests/test_headers.py"].map((path) => ({ path, type: "blob" })),
    },
    "/repos/o/r/issues/10/comments": [{ body: "I'm working on this, PR soon" }],
    "/repos/o/r/issues/11/comments": [{ body: "Confirmed on main." }],
    "/repos/o/r/issues?": [
      { number: 10, title: "client hangs", body: REPORT, html_url: "u10", labels: [{ name: "bug" }], comments: 1, created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-10T00:00:00Z" },
      { number: 11, title: "parse_headers crashes on empty input", body: REPORT, html_url: "u11", labels: [{ name: "bug" }], comments: 1, created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-10T00:00:00Z" },
      { number: 12, title: "a PR, not an issue", body: "", html_url: "u12", labels: [], comments: 0, created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-10T00:00:00Z", pull_request: {} },
    ],
    "/repos/o/r": { default_branch: "main", private: false, visibility: "public" },
    "/users/dev/repos": [{ language: "Python", fork: false, pushed_at: "2026-11-01T00:00:00Z" }],
    "/search/issues": { total_count: 4, items: [{ title: "fix(headers): handle empty header values", repository_url: "x" }] },
  };
}

describe("parseRepoInput", () => {
  it("accepts owner/name and github URLs, rejects junk", () => {
    assert.deepEqual(parseRepoInput("o/r"), { owner: "o", repo: "r" });
    assert.deepEqual(parseRepoInput("https://github.com/o/r.git/"), { owner: "o", repo: "r" });
    assert.deepEqual(parseRepoInput("https://github.com/o/r/issues/5"), { owner: "o", repo: "r", issue: 5 });
    for (const typed of ["github.com/o/r/", "git@github.com:o/r.git", "ssh://git@github.com/o/r", "https://www.github.com/o/r/pulls", "  o/r  "]) assert.deepEqual(parseRepoInput(typed), { owner: "o", repo: "r" }, typed);
    assert.equal(parseRepoInput("react"), null);
    assert.equal(parseRepoInput("not a repo"), null);
    assert.equal(parseRepoInput("../../etc/passwd"), null);
  });
});

describe("guessTestCommand", () => {
  it("reads the ecosystem from build files", () => {
    assert.equal(guessTestCommand(["package.json", "pnpm-lock.yaml"], { scripts: { test: "vitest" } }), "pnpm test");
    assert.equal(guessTestCommand(["package.json"], { scripts: { test: 'echo "Error: no test specified" && exit 1' } }), null);
    assert.equal(guessTestCommand(["Cargo.toml"], null), "cargo test");
    assert.equal(guessTestCommand(["pyproject.toml", "tests/test_a.py"], null), "pytest");
    assert.equal(guessTestCommand(["README.md"], null), null);
  });
});

describe("scoutRepository", () => {
  it("ranks, drops PRs, demotes claimed issues after reading threads, and builds a guide", async () => {
    githubFixture();
    const result = await scoutRepository({ repo: "o/r", user: "dev", env: {} });
    assert.equal(result.considered, 2);
    assert.equal(result.testCommand, "pytest");
    assert.equal(result.picks[0]!.number, 11);
    assert.equal(result.picks[0]!.pickable, true);
    const claimed = result.picks.find((p) => p.number === 10)!;
    assert.equal(claimed.pickable, false);
    assert.equal(result.picks[0]!.leads[0]!.path, "src/httpkit/headers.py");
    assert.match(result.picks[0]!.guide[2]!.detail, /tests\/test_headers\.py/);
    assert.deepEqual(result.profile, { login: "dev", languages: ["Python"], mergedPrCount: 4 });
    assert.ok(!calls.some((c) => c.includes("tavily")), "no web search without a key");
  });

  it("adds web sightings of the error only when TAVILY_API_KEY is set", async () => {
    githubFixture();
    routes["https://api.tavily.com/search"] = () => Response.json({ results: [{ title: "Same IndexError", url: "https://example.com/t", content: "seen it", score: 0.8 }] });
    const original = globalThis.fetch;
    globalThis.fetch = (async (u: any, i: any) =>
      String(u).startsWith("https://api.tavily.com") ? Response.json({ results: [{ title: "Same IndexError", url: "https://example.com/t", content: "seen it", score: 0.8 }] }) : original(u, i)) as typeof fetch;
    const result = await scoutRepository({ repo: "o/r", env: { TAVILY_API_KEY: "tvly-x" } });
    assert.equal(result.picks[0]!.seenElsewhere[0]!.url, "https://example.com/t");
  });

  it("says when web search was down instead of showing it as nothing found", async () => {
    githubFixture();
    const original = globalThis.fetch;
    globalThis.fetch = (async (u: any, i: any) =>
      String(u).startsWith("https://api.tavily.com") ? new Response("unavailable", { status: 503 }) : original(u, i)) as typeof fetch;
    const result = await scoutRepository({ repo: "o/r", env: { TAVILY_API_KEY: "tvly-x" } });
    assert.deepEqual(result.picks[0]!.seenElsewhere, []);
    assert.ok(
      result.notes.some((n) => /web search/i.test(n) && /HTTP 503/.test(n)),
      `no note says Tavily failed: ${JSON.stringify(result.notes)}`,
    );
    assert.ok(!result.notes.join(" ").includes("tvly-x"), "the key never appears in a note");
  });

  it("caps Tavily calls per run and says how many picks went unsearched", async () => {
    githubFixture();
    const original = globalThis.fetch;
    let tavilyCalls = 0;
    globalThis.fetch = (async (u: any, i: any) => {
      if (String(u).startsWith("https://api.tavily.com")) {
        tavilyCalls += 1;
        return Response.json({ results: [] });
      }
      return original(u, i);
    }) as typeof fetch;
    const result = await scoutRepository({ repo: "o/r", env: { TAVILY_API_KEY: "tvly-x", TAVILY_MAX_CALLS_PER_RUN: "0" } });
    assert.equal(tavilyCalls, 0);
    assert.ok(result.notes.some((n) => /capped at 0/.test(n)), `no note about the cap: ${JSON.stringify(result.notes)}`);
  });

  it("keeps working without a profile and says so when the profile can't be read", async () => {
    githubFixture();
    delete routes["/users/dev/repos"];
    const result = await scoutRepository({ repo: "o/r", user: "dev", env: {} });
    assert.equal(result.profile, null);
    assert.ok(result.notes.some((n) => /isn't personalised/.test(n)));
  });
});

describe("tavilySearch", () => {
  it("sends a bearer key, keeps only http(s) results, and hides the key on failure", async () => {
    let seenAuth = "";
    const ok = (async (_u: any, init: any) => {
      seenAuth = init.headers.Authorization;
      return Response.json({ results: [{ title: "a", url: "https://a.example", content: "x" }, { title: "bad", url: "javascript:alert(1)" }] });
    }) as typeof fetch;
    const hits = await tavilySearch("err", "tvly-secret", { fetchImpl: ok });
    assert.equal(seenAuth, "Bearer tvly-secret");
    assert.deepEqual(hits.map((h) => h.url), ["https://a.example"]);
    const fail = (async () => new Response("tvly-secret invalid", { status: 401 })) as typeof fetch;
    await assert.rejects(tavilySearch("err", "tvly-secret", { fetchImpl: fail }), (e: Error) => !e.message.includes("tvly-secret"));
  });
});
