import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { allowance } from "./allowance";
import { callsPerRun, webSearch } from "./index";
import { errorSeenBefore, unansweredQuestion } from "./objectives";
import { webHandler } from "./route.server";

type Call = { url: string; headers: Record<string, string>; body: any };

/** Stands in for the network: remembers what was sent and answers with `reply`. */
function network(reply: () => Response) {
  const calls: Call[] = [];
  const fetchImpl = (async (url: any, init: any) => {
    calls.push({ url: String(url), headers: init.headers, body: JSON.parse(init.body) });
    return reply();
  }) as typeof fetch;
  return { calls, fetchImpl };
}
const EXA = { EXA_API_KEY: "exa-secret" }, TAVILY = { TAVILY_API_KEY: "tvly-secret" };
const ask = { query: "does it support graphql", objective: "find out" };

describe("which search is used", () => {
  it("is Exa when both have a key, Tavily when only it does, and none without", () => {
    assert.equal(webSearch({ ...EXA, ...TAVILY })?.name, "Exa");
    assert.equal(webSearch(TAVILY)?.name, "Tavily");
    assert.equal(webSearch({ EXA_API_KEY: "  " }), null);
  });
  it("doesn't spend a search on nothing", async () => {
    const { calls, fetchImpl } = network(() => Response.json({ results: [] }));
    assert.deepEqual(await webSearch(EXA, fetchImpl)!.search({ query: "  ", objective: "x" }), []);
    assert.equal(calls.length, 0);
  });
  it("reads the cap per run, under its old name too", () => {
    assert.equal(callsPerRun({}), 5);
    assert.equal(callsPerRun({ WEB_SEARCH_CALLS_PER_RUN: "2", TAVILY_MAX_CALLS_PER_RUN: "9" }), 2);
    assert.equal(callsPerRun({ TAVILY_MAX_CALLS_PER_RUN: "0" }), 0);
    assert.equal(callsPerRun({ WEB_SEARCH_CALLS_PER_RUN: "lots" }), 5);
  });
});

describe("Exa", () => {
  it("sends the request its guide recommends, and nothing more", async () => {
    const { calls, fetchImpl } = network(() => Response.json({ results: [] }));
    await webSearch(EXA, fetchImpl)!.search(ask);
    assert.equal(calls[0]!.url, "https://api.exa.ai/search");
    assert.equal(calls[0]!.headers["x-api-key"], "exa-secret");
    assert.deepEqual(calls[0]!.body, { query: ask.query, objective: ask.objective, type: "auto", contents: { highlights: true } });
  });
  it("turns results into links, with the matching passages, and drops what isn't one", async () => {
    const { fetchImpl } = network(() => Response.json({ results: [
      { title: null, url: "https://a.example/page", highlights: ["one\n line", "two"] },
      { title: "No passages", url: "https://b.example" },
      { title: "bad", url: "javascript:alert(1)" }, { title: "none" },
    ] }));
    assert.deepEqual(await webSearch(EXA, fetchImpl)!.search(ask), [
      { title: "https://a.example/page", url: "https://a.example/page", snippet: "one line … two" },
      { title: "No passages", url: "https://b.example", snippet: "" },
    ]);
  });
});

describe("Tavily", () => {
  it("sends a bearer key and keeps to its 400 characters", async () => {
    const { calls, fetchImpl } = network(() => Response.json({ results: [{ title: "a", url: "https://a.example", content: "x" }] }));
    const hits = await webSearch(TAVILY, fetchImpl)!.search({ ...ask, query: "q".repeat(500) });
    assert.equal(calls[0]!.headers.Authorization, "Bearer tvly-secret");
    assert.equal(calls[0]!.body.query.length, 400);
    assert.deepEqual(hits, [{ title: "a", url: "https://a.example", snippet: "x" }]);
  });
  // Scores and pages as Tavily gave them on 28 December 2026.
  const deno = { ...ask, query: "does it support Deno", project: "redis/node-redis" };
  it("looks through the project's own pages first, and stops there when one answers", async () => {
    const { calls, fetchImpl } = network(() => Response.json({ results: [{ title: "Release v10", url: "https://github.com/o/r/releases/1", score: 0.78, content: "# Repository navigation\n- Use [...] `.clear()` now rejects the promises of the removed tasks [...] # Migration" }] }));
    const hits = await webSearch(TAVILY, fetchImpl)!.search({ ...ask, query: "does clear reject removed tasks", project: "o/r" });
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0]!.body.include_domains, ["github.com/o/r"]);
    assert.equal(hits[0]!.snippet, "`.clear()` now rejects the promises of the removed tasks", "the piece that answers, not the page's menu");
  });
  it("says nothing rather than offer another project's page", async () => {
    let n = 0;
    const { calls, fetchImpl } = network(() => Response.json({ results: n++ ? [{ title: "Redis client for Deno", url: "https://github.com/denodrivers/redis", score: 0.62, content: "deno add" }, { title: "Deno and Redis", url: "https://b.example", score: 0.5, content: "redis/node-redis runs on Deno" }] : [{ title: "Activity", url: "https://github.com/redis/node-redis/activity", score: 0.08, content: "Skip to content" }] }));
    assert.deepEqual((await webSearch(TAVILY, fetchImpl)!.search(deno)).map((h) => h.url), ["https://b.example"]);
    assert.equal(calls[1]!.body.include_domains, undefined);
  });
  it("asks for the exact words of an error", async () => {
    const { calls, fetchImpl } = network(() => Response.json({ results: [] }));
    await webSearch(TAVILY, fetchImpl)!.search(errorSeenBefore("o/r", "TypeError: x"));
    assert.equal(calls[0]!.body.exact_match, true);
  });
});

describe("when the search breaks", () => {
  for (const [env, name] of [[EXA, "Exa"], [TAVILY, "Tavily"]] as const) it(`${name}: says what happened without the key or the server's words`, async () => {
    const refused = network(() => new Response(`${JSON.stringify(env)} is invalid`, { status: 401 }));
    await assert.rejects(webSearch(env, refused.fetchImpl)!.search(ask), { message: `${name} search failed (HTTP 401).` });
    const down = (async () => { throw new Error("secret details"); }) as typeof fetch;
    await assert.rejects(webSearch(env, down)!.search(ask), { message: `${name} could not be reached.` });
    const garbled = network(() => new Response("<html>"));
    await assert.rejects(webSearch(env, garbled.fetchImpl)!.search(ask), { message: `${name} sent a reply that couldn't be read.` });
  });
});

describe("what each search is for", () => {
  it("names the project, what to leave out and what to pull", () => {
    for (const q of [unansweredQuestion("o/r", "Does it do X?"), errorSeenBefore("o/r", "TypeError: x")]) {
      assert.match(q.objective, /o\/r/);
      assert.match(q.objective, /Rank first .* Exclude .* Pull /);
    }
    assert.ok(errorSeenBefore("o/r", "e".repeat(900)).query.length < 200);
  });
});

describe("the allowance", () => {
  it("gives a visitor so many an hour, and everyone together so many a day", () => {
    const take = allowance({ perVisitorHour: 2, perDay: 3 }), hour = 3_600_000;
    assert.deepEqual([take("a", 0), take("a", 1), take("a", 2)], [true, true, false]);
    assert.equal(take("a", hour + 2), true, "an hour later");
    assert.equal(take("b", hour + 3), false, "three today already");
    assert.equal(take("b", 24 * hour + 2), true, "the next day");
  });
});

describe("GET /api/web", () => {
  const get = (query = "", headers = {}) => new Request(`https://site.example/api/web${query}`, { headers });
  const question = "?repo=o/r&q=Does+it+support+GraphQL%3F";
  const found = () => Response.json({ results: [{ title: "Yes", url: "https://a.example", highlights: ["since 2.0"] }] });

  it("says which search is set up, so the page offers nothing when none is", async () => {
    assert.deepEqual(await (await webHandler()(get(), {})).json(), { provider: null, hits: [] });
    assert.deepEqual(await (await webHandler()(get(question), {})).json(), { provider: null, hits: [] });
    assert.deepEqual(await (await webHandler()(get(), EXA)).json(), { provider: "Exa", hits: [] });
  });
  it("answers, and asks only once for the same question", async () => {
    const { calls, fetchImpl } = network(found), handle = webHandler();
    for (const q of [question, question.toLowerCase()]) {
      const body = await (await handle(get(q), EXA, fetchImpl)).json();
      assert.equal(body.hits[0].snippet, "since 2.0");
    }
    assert.equal(calls.length, 1);
  });
  it("turns away a bad project, another site, and a visitor who has had enough", async () => {
    const { calls, fetchImpl } = network(found), handle = webHandler({ perVisitorHour: 1, perDay: 9 });
    assert.equal((await handle(get("?repo=nope&q=x"), EXA, fetchImpl)).status, 400);
    assert.equal((await handle(get(question, { "sec-fetch-site": "cross-site" }), EXA, fetchImpl)).status, 403);
    assert.equal((await handle(get(question), EXA, fetchImpl)).status, 200);
    assert.equal((await handle(get(`${question}2`), EXA, fetchImpl)).status, 429);
    assert.equal(calls.length, 1);
  });
  it("says so when the search is down, and tries again next time", async () => {
    let up = false;
    const { fetchImpl } = network(() => (up ? found() : new Response("", { status: 500 }))), handle = webHandler();
    const failed = await handle(get(question), EXA, fetchImpl);
    assert.equal(failed.status, 502);
    assert.equal((await failed.json()).error, "Exa search failed (HTTP 500).");
    up = true;
    assert.equal((await handle(get(question), EXA, fetchImpl)).status, 200);
  });
});
