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
    assert.deepEqual(read(["https://x.dev/es/a", "https://ja.x.dev/a", "https://discourse.x.dev/t/1", "https://x.dev/blog/a", "https://x.dev/en/history/changelog-2.html", "https://x.dev/docs/whatsnew/3", "https://notx.dev/a", hit("https://x.dev/weak", 0.45), "https://docs.x.dev/a"]), ["https://docs.x.dev/a"]);
  });
  it("reads the newest version, and says which one it read", () => {
    assert.deepEqual(read(["https://x.dev/v4/a", "https://x.dev/v10/a", hit("https://x.dev/a", 0.7)]), ["https://x.dev/a"]);
    assert.deepEqual(read(["https://x.dev/v4/a", "https://x.dev/v10/a", "https://x.dev/next/a"]), ["https://x.dev/next/a"]);
    assert.deepEqual(read(["https://x.dev/next/a", "https://x.dev/stable/a", "https://x.dev/release-3.2/a"]), ["https://x.dev/stable/a"]);
    assert.equal(versionOf("https://x.dev/en/release-3.2/a"), "3.2");
    assert.equal(versionOf("https://x.dev/docs/v4/a"), "v4");
    assert.equal(versionOf("https://x.dev/docs/a"), null);
    for (const id of ["25795-opensearch", "20260", "404-page"]) assert.equal(versionOf(`https://x.dev/boards/${id}`), null, id);
    for (const [path, v] of [["5x", "5x"], ["v4.x", "v4.x"], ["1.x-lts", "1.x"], ["20", "20"]]) assert.equal(versionOf(`https://x.dev/${path}/a`), v);
    assert.equal(versionOf("https://x.dev/en/2.5-archived/a"), "2.5");
    assert.deepEqual(read(["https://x.dev/en/2.5-archived/a", hit("https://x.dev/en/main/a", 0.65)])[0], "https://x.dev/en/main/a");
  });
});

const text = [
  "# Tasks", "", "Tasks run in the background.", "", "## Stopping a task", "", "Call `task_stop` with the `TASK_ID_` you were given:", "", "```js", "stop(id);", "```", "",
  "## Pausing", "", "Pausing isn't possible yet.",
].join("\n");
const page = (passages: string[], url = "https://x.dev/docs/tasks") => ({ url, title: "Tasks", text, passages });

describe("which of their pages", () => {
  it("compares versions of one page, not a versioned page with some other page", () => {
    assert.equal(read([hit("https://x.dev/docs/4.x/imports", 0.76), hit("https://x.dev/docs/bridge", 0.7)])[0], "https://x.dev/docs/4.x/imports");
  });
  it("knows a page called next from the docs for the next version", () => {
    assert.deepEqual(read([hit("https://x.dev/docs/iterators/next", 0.95), hit("https://x.dev/docs/iterators", 0.6)]), ["https://x.dev/docs/iterators/next", "https://x.dev/docs/iterators"]);
  });
  it("reads only the newest front page of the docs", () => {
    assert.deepEqual(read([hit("https://x.dev/docs/4.x/", 0.95), hit("https://x.dev/docs/5.x/", 0.8), hit("https://x.dev/docs/install", 0.7)]), ["https://x.dev/docs/5.x", "https://x.dev/docs/install"]);
    assert.deepEqual(read([hit("https://x.dev/docs/next", 0.95), hit("https://x.dev/docs/latest", 0.8)]), ["https://x.dev/docs/latest"]);
  });
  it("opens the page itself, not the source it was built from", () => {
    assert.equal(tidy("https://x.dev/en/stable/_sources/guide/beat.rst.txt"), "https://x.dev/en/stable/guide/beat.html");
    assert.equal(tidy("https://x.dev/raw/docs/4.x/imports.md"), "https://x.dev/docs/4.x/imports");
  });
  it("drops a name in front of the address, and reads the same page once over http and https", () => {
    assert.equal(tidy("https://contact@x.dev/a"), "https://x.dev/a");
    assert.deepEqual(read(["https://x.dev/a", hit("http://x.dev/a", 0.7)]), ["https://x.dev/a"]);
  });
  it("prefers the docs to what users uploaded", () => {
    assert.equal(read([hit("https://x.dev/workflows/2646-prune-history", 0.79), hit("https://docs.x.dev/host/pruning", 0.7)])[0], "https://docs.x.dev/host/pruning");
    assert.equal(read([hit("https://x.dev/plugins/old-source", 0.71), hit("https://x.dev/docs/sources/search", 0.62)])[0], "https://x.dev/docs/sources/search");
    assert.deepEqual(read(["https://x.dev/configuration/sitemap"]), ["https://x.dev/configuration/sitemap"]);
  });
  it("trusts a page less the older its version is", () => {
    assert.equal(read([hit("https://x.dev/v2/docs/usage", 0.84), hit("https://x.dev/docs/v6/raw", 0.8), hit("https://x.dev/docs/v7/other", 0.62)])[0], "https://x.dev/docs/v6/raw");
  });
  it("leaves a page marked deprecated for last", () => {
    assert.equal(read([hit("https://x.dev/docs/latest/ignore-deprecated", 0.75), hit("https://x.dev/docs/v9.x/ignore", 0.74)])[0], "https://x.dev/docs/v9.x/ignore");
  });
  it("keeps what the search picked from every copy of the page", () => {
    const [p] = pagesToRead([hit("https://x.dev/1.5/_sources/a.rst.txt", 0.82), hit("https://x.dev/1.8/a.html", 0.77)], "x.dev");
    assert.equal(p!.url, "https://x.dev/1.8/a.html"); assert.deepEqual(p!.copies.sort(), ["https://x.dev/1.5/a.html", "https://x.dev/1.8/a.html"]);
  });
});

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
  it("doesn't count the project's own name as something in common", () => {
    const p = [{ ...page(["Tasks run in the background."]), text: "# Run\n\nPebble runs your tests in the background." , passages: ["Pebble runs your tests in the background."] }];
    assert.equal(answerFrom(p, "Does pebble test zig?", "pebble")!.close, true);
    assert.equal(answerFrom(p, "Does pebble test in the background?", "pebble")!.close, false);
  });
  it("finds the line further down the section the search picked", () => {
    const deep = "# Watching\n\nThis page covers what is watched and how to exclude paths.\n\n## Watch mode\n\nYour program restarts when a file changes.\n\nExclude files with this flag:\n\n```\nrun --watch-exclude=a.ts\n```";
    const a = answerFrom([{ ...page(["This page covers what is watched and how to exclude paths.", "Your program restarts when a file changes."]), text: deep }], "How do I exclude files from watching?")!;
    assert.equal(a.code, "run --watch-exclude=a.ts");
  });
  it("leaves out the empty lines some pages put between lines of code", () => {
    const code = Array.from({ length: 12 }, (_, i) => `step ${i}`), a = answerFrom([{ ...page(["Run every step:"]), text: `# Steps\n\nRun every step:\n\n\`\`\`\n${code.join("\n\n")}\n\`\`\`` }], "How do I run every step?")!;
    assert.equal(a.code, code.join("\n"));
  });
  it("shows the example a line looks back at", () => {
    const back = "# Imports\n\nSet this:\n\n```\nimports: { auto: false }\n```\n\nThis will disable imports completely, everywhere.";
    assert.equal(answerFrom([{ ...page(["This will disable imports completely, everywhere."]), text: back }], "How do I disable imports completely?")!.code, "imports: { auto: false }");
  });
  it("is judged by what is shown, not by the rest of a long example", () => {
    const long = [...Array.from({ length: 16 }, (_, i) => `open file ${i}`), "verify webhook signature"].join("\n");
    const a = answerFrom([{ ...page([long, "Verify the signature of a webhook with its secret."]), text: `# Setup\n\n\`\`\`\n${long}\n\`\`\`\n\n# Security\n\nVerify the signature of a webhook with its secret.` }], "How do I verify a webhook signature?")!;
    assert.equal(a.quote, "Verify the signature of a webhook with its secret."); assert.equal(a.close, false);
  });
  it("isn't an answer because the page's title sounds like the question", () => {
    const a = answerFrom([{ url: "https://x.dev/docs/windows", title: "Windows installation", text: "# Support\n\nPlease visit the community forum for further assistance.", passages: ["Please visit the community forum for further assistance."] }], "How does Windows installation work?")!;
    assert.equal(a.close, true);
  });
  it("keeps empty lines that are part of a short example", () => {
    const code = 'message = """first\n\nlast"""\n\nprint(message)';
    assert.equal(answerFrom([{ ...page(["Print a message:"]), text: `# Printing\n\nPrint a message:\n\n\`\`\`\n${code}\n\`\`\`` }], "How do I print a message?")!.code, code);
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
  it("offers the page when the search is unsure of it, and then looks further", async () => {
    const { urls, fetchImpl } = net([{ ...good[0], score: 0.35 }]), body = await (await webHandler()(get("Does it work with COBOL?"), env, fetchImpl)).json();
    assert.deepEqual(body.site, { host: "x.dev", answer: null, pages: [{ title: "Tasks", url: "https://x.dev/docs/tasks" }] }); assert.ok(!urls.some((u) => u.includes("firecrawl"))); assert.ok(urls.length > 1);
  });
  it("says no, and names the nearest page, when the line only shares some words", async () => {
    const { fetchImpl } = net([{ ...good[0], content: "Pausing isn't possible yet." }]), body = await (await webHandler()(get("Can pausing wait for billing invoices?"), env, fetchImpl)).json();
    assert.deepEqual(body.site, { host: "x.dev", answer: null, pages: [{ title: "Tasks", url: "https://x.dev/docs/tasks" }] });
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
    assert.deepEqual(body.site, { host: "x.dev", answer: null, pages: [{ title: "Tasks", url: "https://x.dev/docs/tasks" }] });
  });
  it("offers nothing when nothing is close", async () => {
    const { fetchImpl } = net([{ ...good[0], score: 0.1 }]), body = await (await webHandler()(get("Does it work with COBOL?"), env, fetchImpl)).json();
    assert.deepEqual(body.site, { host: "x.dev", answer: null });
  });
  it("knows a book is where Rust projects keep their docs", () => {
    assert.deepEqual(read([hit("https://x.dev/commands/docs/to_xml", 0.6), hit("https://x.dev/book/strings", 0.57), hit("https://x.dev/showcase", 0.62)]), ["https://x.dev/commands/docs/to_xml", "https://x.dev/book/strings"]);
  });
});
