import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { FIRECRAWL_CLOUD_URL, FirecrawlError, firecrawlConfig, scrapeWithFirecrawl } from "./firecrawl.server.ts";

const KEY = "fc-test-secret-key";

function fakeFetch(respond: (url: string, init: RequestInit) => Response) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const impl = (async (url: any, init: any) => {
    calls.push({ url: String(url), init });
    return respond(String(url), init);
  }) as typeof fetch;
  return { impl, calls };
}

const ok = (body: unknown) =>
  new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });

describe("firecrawlConfig", () => {
  it("is off with no key and no self-hosted URL", () => {
    assert.equal(firecrawlConfig({}), null);
    assert.equal(firecrawlConfig({ FIRECRAWL_API_KEY: "   " }), null);
  });

  it("uses the cloud API when only a key is set", () => {
    for (const name of ["FIRECRAWL_API_KEY", "FIRECRAWL_KEY", "FIRECRAWL_API"]) assert.deepEqual(firecrawlConfig({ [name]: KEY }), { baseUrl: FIRECRAWL_CLOUD_URL, apiKey: KEY }, name);
  });

  it("uses a self-hosted instance without a key, trimming trailing slashes", () => {
    assert.deepEqual(firecrawlConfig({ FIRECRAWL_API_URL: "https://fc.example.com//" }), {
      baseUrl: "https://fc.example.com",
      apiKey: undefined,
    });
  });
});

describe("scrapeWithFirecrawl", () => {
  const config = { baseUrl: FIRECRAWL_CLOUD_URL, apiKey: KEY };

  it("posts a v2 markdown scrape with bearer auth and returns the page", async () => {
    const { impl, calls } = fakeFetch(() =>
      ok({
        success: true,
        data: {
          markdown: "# Guide\n\nBody text.",
          metadata: { title: "Guide", url: "https://docs.example.com/guide/", statusCode: 200, contentType: "text/html" },
        },
      }),
    );
    const page = await scrapeWithFirecrawl("https://docs.example.com/guide", config, { fetchImpl: impl });
    assert.equal(page.markdown, "# Guide\n\nBody text.");
    assert.equal(page.title, "Guide");
    assert.equal(page.finalUrl, "https://docs.example.com/guide/");
    assert.equal(calls.length, 1);
    assert.equal(calls[0]!.url, `${FIRECRAWL_CLOUD_URL}/v2/scrape`);
    assert.equal((calls[0]!.init.headers as Record<string, string>).Authorization, `Bearer ${KEY}`);
    const sent = JSON.parse(String(calls[0]!.init.body));
    assert.deepEqual(sent.formats, ["markdown"]);
    assert.equal(sent.onlyMainContent, true);
    assert.equal(sent.url, "https://docs.example.com/guide");
  });

  it("sends no Authorization header to a keyless self-hosted instance", async () => {
    const { impl, calls } = fakeFetch(() => ok({ success: true, data: { markdown: "text" } }));
    await scrapeWithFirecrawl("https://a.example", { baseUrl: "https://fc.local.example" }, { fetchImpl: impl });
    assert.equal("Authorization" in (calls[0]!.init.headers as Record<string, string>), false);
  });

  it("classifies service failures as unavailable so the caller can fall back", async () => {
    for (const status of [401, 402, 429, 500, 503]) {
      const { impl } = fakeFetch(() => new Response("nope", { status }));
      await assert.rejects(
        scrapeWithFirecrawl("https://a.example", config, { fetchImpl: impl }),
        (e: unknown) => e instanceof FirecrawlError && e.kind === "unavailable" && e.status === status,
        String(status),
      );
    }
    const { impl } = fakeFetch(() => {
      throw new TypeError("fetch failed");
    });
    await assert.rejects(
      scrapeWithFirecrawl("https://a.example", config, { fetchImpl: impl }),
      (e: unknown) => e instanceof FirecrawlError && e.kind === "unavailable",
    );
  });

  it("classifies a missing or empty page as a page error", async () => {
    const cases = [
      ok({ success: true, data: { markdown: "x", metadata: { statusCode: 404 } } }),
      ok({ success: true, data: { markdown: "   " } }),
      ok({ success: false, error: "blocked" }),
      new Response("bad request", { status: 400 }),
    ];
    for (const response of cases) {
      const { impl } = fakeFetch(() => response.clone());
      await assert.rejects(
        scrapeWithFirecrawl("https://a.example", config, { fetchImpl: impl }),
        (e: unknown) => e instanceof FirecrawlError && e.kind === "page",
      );
    }
  });

  it("never puts the API key in an error message", async () => {
    for (const status of [401, 402, 429, 500, 400]) {
      const { impl } = fakeFetch(() => new Response(`echo ${KEY}`, { status }));
      await assert.rejects(scrapeWithFirecrawl("https://a.example", config, { fetchImpl: impl }), (e: unknown) => {
        assert.ok(!(e as Error).message.includes(KEY));
        return true;
      });
    }
  });
});
