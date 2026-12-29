import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { webHandler } from "./route.server";
import { answerFrom, blocksOf, linkTo, pagesToRead, siteOf, tidy, versionOf } from "./their-site";

const hit = (url: string, score = 0.8) => ({ url, title: url, score });
const read = (urls: Array<string | ReturnType<typeof hit>>, site = "x.dev") => pagesToRead(urls.map((u) => (typeof u === "string" ? hit(u) : u)), site).map((p) => p.url);

describe("a project's own website", () => {
  it("is the homepage it names, not a profile somewhere else", () => {
    assert.equal(siteOf("https://www.x.dev/docs"), "x.dev");
    assert.equal(siteOf("x.dev"), "x.dev");
    for (const no of [null, "", "https://github.com/o/r", "https://discord.gg/abc", "http://127.0.0.1/", "http://localhost", "not a site"]) assert.equal(siteOf(no), null, String(no));
  });
  it("opens the page a person would, once", () => {
    assert.equal(tidy("https://x.dev/a/b.md?utm=1#c"), "https://x.dev/a/b");
    assert.deepEqual(read(["https://x.dev/a/", "https://x.dev/a.md"]), ["https://x.dev/a"]);
  });
  it("leaves out other languages, forums, blogs, other sites and weak matches", () => {
    assert.deepEqual(read(["https://x.dev/es/a", "https://ja.x.dev/a", "https://discourse.x.dev/t/1", "https://x.dev/blog/a", "https://x.dev/en/history/changelog-2.html", "https://x.dev/docs/whatsnew/3", "https://notx.dev/a", hit("https://x.dev/weak", 0.54), "https://docs.x.dev/a"]), ["https://docs.x.dev/a"]);
  });
  it("reads the newest version, and says which one it read", () => {
    assert.deepEqual(read(["https://x.dev/v4/a", "https://x.dev/v10/a", hit("https://x.dev/a", 0.7)]), ["https://x.dev/a", "https://x.dev/v10/a"]);
    assert.equal(versionOf("https://x.dev/docs/v4/a"), "v4");
    assert.equal(versionOf("https://x.dev/docs/a"), null);
    assert.equal(versionOf("https://x.dev/en/2.5-archived/a"), "2.5");
    assert.deepEqual(read(["https://x.dev/en/2.5-archived/a", hit("https://x.dev/en/main/a", 0.65)])[0], "https://x.dev/en/main/a");
  });
});

const text = [
  "# Tasks", "", "Tasks run in the background.", "", "## Stopping a task", "", "Call `task_stop` with the `TASK_ID_` you were given:", "", "```js", "stop(id);", "```", "",
  "## Pausing", "", "Pausing isn't possible yet.",
].join("\n");
const page = (passages: string[], url = "https://x.dev/docs/tasks") => ({ url, title: "Tasks", text, passages });

describe("the line on their page", () => {
  it("is quoted whole, with its example and a link that opens at it", () => {
    const a = answerFrom([page(["Call `task_stop` with the `TASK_ID_` you were given: ```js stop(id); ```"])], "How do I stop a task?")!;
    assert.equal(a.quote, "Call task_stop with the TASK_ID_ you were given:");
    assert.equal(a.code, "stop(id);");
    assert.equal(a.heading, "Stopping a task");
    assert.equal(a.link, "https://x.dev/docs/tasks#:~:text=Call%20task_stop%20with%20the%20TASK_ID_%20you%20were%20given%3A");
  });
  it("is called the closest line when it shares half the question or less", () => {
    const p = [page(["Pausing isn't possible yet."])];
    assert.equal(answerFrom(p, "Is pausing possible yet?")!.close, false); assert.equal(answerFrom(p, "Can pausing wait for billing invoices?")!.close, true);
  });
  it("is only ever text that is on the page", () => {
    assert.equal(answerFrom([page(["You can stop any task by pressing the red button in the corner."])], "How do I stop a task?"), null);
    assert.equal(answerFrom([], "How do I stop a task?"), null);
  });
  it("keeps to one heading when it looks for the example", () => {
    const a = answerFrom([page(["Pausing isn't possible yet."])], "Can I pause a task?")!;
    assert.equal(a.quote, "Pausing isn't possible yet."); assert.equal(a.code, null);
  });
  it("shows the part of a long example that a comment names", () => {
    const code = [...Array.from({ length: 14 }, (_, i) => `# Step ${i}\nrun ${i}\n`), "# Restart a task\nrun restart"].join("\n"), long = { ...page([code]), text: `# Examples\n\n\`\`\`\n${code}\n\`\`\`` };
    assert.equal(answerFrom([long], "How do I restart a task?")!.code, "# Restart a task\nrun restart");
  });
  it("drops the copy-link labels sites put in headings", () => {
    assert.equal(blocksOf("## Usage [Anchor](https://x.dev/a#usage)\n\nSome words here.")[0]!.heading, "Usage");
    assert.equal(blocksOf("# [Tasks](https://x.dev/a#top)\n\nSome words here.")[0]!.heading, "Tasks");
  });
  it("links to the page alone when there's nothing to find on it", () => assert.equal(linkTo("https://x.dev/a", "no"), "https://x.dev/a"));
});

describe("GET /api/web with a site", () => {
  const env = { TAVILY_API_KEY: "t", FIRECRAWL_API: "f" }, get = (q: string) => new Request(`https://site.example/api/web?repo=o/r&site=x.dev&q=${encodeURIComponent(q)}`);
  const net = (results: object[], scrape: () => Response = () => Response.json({ success: true, data: { markdown: text, metadata: { title: "Tasks", statusCode: 200 } } })) => {
    const urls: string[] = [], bodies: Array<{ include_domains?: string[] }> = [];
    const fetchImpl = (async (url: string, init: RequestInit) => { urls.push(String(url)); bodies.push(JSON.parse(String(init.body)) as object); return String(url).includes("firecrawl") ? scrape() : Response.json({ results: bodies.at(-1)!.include_domains?.[0] === "x.dev" ? results : [] }); }) as unknown as typeof fetch;
    return { urls, fetchImpl };
  };
  const good = [{ url: "https://x.dev/docs/tasks", title: "Tasks", score: 0.8, content: "Call `task_stop` with the `TASK_ID_` you were given:" }];

  it("says whether it can read sites", async () => {
    const ask = async (e: object) => (await (await webHandler()(new Request("https://site.example/api/web"), e as never)).json()) as { reads?: boolean };
    assert.equal((await ask(env)).reads, true);
    assert.equal((await ask({ TAVILY_API_KEY: "t" })).reads, true);
    assert.equal((await ask({ EXA_API_KEY: "e", FIRECRAWL_API_KEY: "f" })).reads, undefined);
  });
  it("answers from the site with one search and one page", async () => {
    const { urls, fetchImpl } = net(good), body = await (await webHandler()(get("How do I stop a task?"), env, fetchImpl)).json();
    assert.equal(body.site.answer.code, "stop(id);"); assert.deepEqual(body.hits, []); assert.equal(urls.length, 2);
  });
  it("says the site doesn't say, and then looks further", async () => {
    const { urls, fetchImpl } = net([{ ...good[0], score: 0.3 }]), body = await (await webHandler()(get("Does it work with COBOL?"), env, fetchImpl)).json();
    assert.deepEqual(body.site, { host: "x.dev", answer: null }); assert.ok(!urls.some((u) => u.includes("firecrawl"))); assert.ok(urls.length > 1);
  });
  it("uses the search's copy when the page can't be read", async () => {
    const { fetchImpl } = net([{ ...good[0], raw_content: text }], () => new Response("", { status: 401 })), body = await (await webHandler()(get("How do I stop a task?"), env, fetchImpl)).json();
    assert.equal(body.site.answer.code, "stop(id);");
  });
  it("needs no Firecrawl key", async () => {
    const { urls, fetchImpl } = net([{ ...good[0], raw_content: text }]), body = await (await webHandler()(get("How do I stop a task?"), { TAVILY_API_KEY: "t" } as never, fetchImpl)).json();
    assert.equal(body.site.answer.code, "stop(id);"); assert.equal(urls.length, 1);
  });
  it("never says a page it couldn't open doesn't answer", async () => {
    const { fetchImpl } = net(good, () => new Response("", { status: 500 })), body = await (await webHandler()(get("How do I stop a task?"), env, fetchImpl)).json();
    assert.equal(body.site, undefined);
  });
});
