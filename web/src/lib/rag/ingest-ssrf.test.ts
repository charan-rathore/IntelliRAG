import "./testing/isolated-pglite-dir.mjs";
import "./testing/close-database.mjs";
import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { fetchRemoteDocument, fetchWebPage, ingestFromUrl, isPrivateIp, assertPublicUrl, safeUrlBasename } from "./ingest.server.ts";

type FetchCall = string;
let calls: FetchCall[] = [];
let handler: (url: string) => Response = () => new Response("plain body content long enough to matter", { status: 200, headers: { "content-type": "text/plain" } });
const realFetch = globalThis.fetch;

beforeEach(() => {
  calls = [];
  handler = () => new Response("plain body content long enough to matter", { status: 200, headers: { "content-type": "text/plain" } });
  globalThis.fetch = (async (url: any) => {
    calls.push(String(url));
    return handler(String(url));
  }) as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = realFetch;
});

describe("isPrivateIp", () => {
  it("flags loopback, RFC1918, link-local, CGNAT and metadata ranges", () => {
    for (const ip of ["127.0.0.1", "10.0.0.5", "172.16.3.4", "172.31.255.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0"]) {
      assert.equal(isPrivateIp(ip), true, ip);
    }
  });

  it("flags IPv6 loopback, link-local, unique-local and v4-mapped private addresses", () => {
    for (const ip of ["::1", "::", "fe80::1", "fc00::1234", "fd00::abcd", "::ffff:127.0.0.1", "::ffff:169.254.169.254"]) {
      assert.equal(isPrivateIp(ip), true, ip);
    }
  });

  it("allows ordinary public addresses", () => {
    for (const ip of ["93.184.216.34", "8.8.8.8", "2606:4700:4700::1111", "172.15.0.1", "172.32.0.1", "100.63.0.1", "192.167.1.1"]) {
      assert.equal(isPrivateIp(ip), false, ip);
    }
  });
});

describe("assertPublicUrl", () => {
  it("rejects non-http schemes", async () => {
    await assert.rejects(assertPublicUrl("file:///etc/passwd"), /http\(s\) URL/);
    await assert.rejects(assertPublicUrl("ftp://example.com/x"), /http\(s\) URL/);
  });

  it("rejects localhost-style hostnames", async () => {
    await assert.rejects(assertPublicUrl("http://localhost:3000/admin"), /private or local address/);
    await assert.rejects(assertPublicUrl("http://service.internal/secret"), /private or local address/);
  });

  it("rejects private IP literals without any fetch", async () => {
    await assert.rejects(assertPublicUrl("http://169.254.169.254/latest/meta-data"), /private or local address/);
    await assert.rejects(assertPublicUrl("http://[::1]/x"), /private or local address/);
  });

  it("rejects hostnames that resolve to a private address", async (t) => {
    // 127.0.0.1.sslip.io is a public DNS wildcard for 127.0.0.1; skip when DNS is unavailable.
    const { lookup } = await import("node:dns/promises");
    try {
      await lookup("127.0.0.1.sslip.io");
    } catch {
      t.skip("external DNS unavailable");
      return;
    }
    await assert.rejects(assertPublicUrl("http://127.0.0.1.sslip.io/"), /private or local address/);
  });
});

describe("remote URL fetching (SSRF guard)", () => {
  it("never issues a request for private addresses", async () => {
    await assert.rejects(fetchRemoteDocument("http://169.254.169.254/latest/meta-data"), /private or local address/);
    await assert.rejects(fetchRemoteDocument("http://192.168.0.1/router-admin"), /private or local address/);
    assert.deepEqual(calls, []);
  });

  it("fetches public URLs normally", async () => {
    const doc = await fetchRemoteDocument("http://93.184.216.34/guide.txt");
    assert.equal(doc.body, "plain body content long enough to matter");
    assert.equal(calls.length, 1);
  });

  it("handles filenames with invalid UTF-8 percent escapes", async () => {
    const doc = await fetchRemoteDocument("http://93.184.216.34/%FF-guide.txt");
    assert.equal(doc.title, "%FF-guide");
  });

  it("safeUrlBasename keeps the raw segment on invalid escapes", () => {
    assert.equal(safeUrlBasename("http://93.184.216.34/%FF-guide.txt"), "%FF-guide.txt");
    assert.equal(safeUrlBasename("http://93.184.216.34/my%20guide.txt"), "my guide.txt");
    assert.equal(safeUrlBasename("http://93.184.216.34/"), "document");
  });

  it("ingestFromUrl tolerates invalid percent escapes in the filename", async () => {
    // Short body stops the pipeline before storage; a URIError here means the
    // production ingester still decodes without a guard.
    handler = () => new Response("short", { status: 200, headers: { "content-type": "text/plain" } });
    await assert.rejects(ingestFromUrl("http://93.184.216.34/%FF-guide.txt"), /too short/);
  });

  it("rejects redirects that point at private addresses", async () => {
    handler = (url) => {
      if (url.includes("93.184.216.34")) {
        return new Response(null, { status: 302, headers: { location: "http://127.0.0.1:8080/internal" } });
      }
      return new Response("internal data", { status: 200 });
    };
    await assert.rejects(fetchRemoteDocument("http://93.184.216.34/guide.txt"), /private or local address/);
    assert.deepEqual(calls, ["http://93.184.216.34/guide.txt"]);
  });

  it("follows public redirects", async () => {
    handler = (url) => {
      if (url.includes("93.184.216.34")) {
        return new Response(null, { status: 301, headers: { location: "http://8.8.8.8/guide.txt" } });
      }
      return new Response("redirected body content long enough to matter", { status: 200, headers: { "content-type": "text/plain" } });
    };
    const doc = await fetchRemoteDocument("http://93.184.216.34/guide.txt");
    assert.equal(doc.body, "redirected body content long enough to matter");
    assert.equal(calls.length, 2);
  });

  it("caps redirect chains", async () => {
    handler = () => new Response(null, { status: 302, headers: { location: "http://93.184.216.34/next" } });
    await assert.rejects(fetchRemoteDocument("http://93.184.216.34/start"), /Too many redirects/);
    assert.ok(calls.length <= 5);
  });
});

describe("fetchWebPage with Firecrawl", () => {
  const env = { FIRECRAWL_API_KEY: "fc-test" };
  const PAGE = "https://93.184.216.34/docs/guide";

  it("uses the plain fetcher when Firecrawl is not configured", async () => {
    const page = await fetchWebPage(PAGE, {});
    assert.equal(page.via, "fetch");
    assert.deepEqual(calls, [PAGE]);
  });

  it("returns Firecrawl markdown and title when configured", async () => {
    handler = (url) =>
      url.endsWith("/v2/scrape")
        ? new Response(JSON.stringify({ success: true, data: { markdown: "# Guide\n\nRendered body.", metadata: { title: "Guide", statusCode: 200 } } }), { status: 200 })
        : new Response("raw", { status: 200 });
    const page = await fetchWebPage(PAGE, env);
    assert.equal(page.via, "firecrawl");
    assert.equal(page.title, "Guide");
    assert.match(page.body, /Rendered body/);
    assert.deepEqual(calls, ["https://api.firecrawl.dev/v2/scrape"]);
  });

  it("falls back to a plain fetch when Firecrawl is unavailable", async () => {
    handler = (url) =>
      url.endsWith("/v2/scrape") ? new Response("busy", { status: 429 }) : new Response("plain body content long enough to matter. ".repeat(6), { status: 200, headers: { "content-type": "text/plain" } });
    const page = await fetchWebPage(PAGE, env);
    assert.equal(page.via, "fetch");
    assert.match(page.notice ?? "", /rate-limited/);
    assert.deepEqual(calls, ["https://api.firecrawl.dev/v2/scrape", PAGE]);
  });

  it("surfaces a page error instead of retrying it", async () => {
    handler = () => new Response(JSON.stringify({ success: true, data: { markdown: "x", metadata: { statusCode: 404 } } }), { status: 200 });
    await assert.rejects(fetchWebPage(PAGE, env), /HTTP 404/);
    assert.equal(calls.length, 1);
  });

  it("still refuses private addresses before asking Firecrawl", async () => {
    await assert.rejects(fetchWebPage("http://169.254.169.254/latest/meta-data", env), /private or local/);
    assert.equal(calls.length, 0);
  });
});
