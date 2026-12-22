import "./testing/isolated-pglite-dir.mjs";
import "./testing/close-database.mjs";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ingestText, htmlToText, assertNotPdf, fetchRemoteDocument } from "./ingest.server.ts";

describe("ingestion guards", () => {
  it("rejects PDF bodies explicitly", async () => {
    await assert.rejects(
      ingestText({ title: "paper", body: "%PDF-1.7 binary junk that is long enough to matter here", sourceType: "markdown" }),
      /PDF ingestion is not supported/,
    );
  });

  it("rejects a PDF whose header sits within the first 1024 bytes", () => {
    const prefixed = "﻿\n%PDF-1.7 binary junk that is long enough to matter here";
    assert.throws(() => assertNotPdf(prefixed), /PDF ingestion is not supported/);
    const bomPrefixed = "\uFEFF%PDF-1.7 binary junk that is long enough to matter here";
    assert.throws(() => assertNotPdf(bomPrefixed), /PDF ingestion is not supported/);
  });

  it("reports binary PDF responses as unsupported PDF before decoding", async () => {
    const fetch = globalThis.fetch;
    globalThis.fetch = async () => new Response(
      Uint8Array.of(0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0x0a, 0xff),
      { headers: { "Content-Type": "Application/PDF; charset=binary" } },
    );
    try {
      await assert.rejects(fetchRemoteDocument("https://1.1.1.1/opaque"), /PDF ingestion is not supported/);
    } finally {
      globalThis.fetch = fetch;
    }
  });

  it("accepts ordinary text mentioning %PDF- past the first 1024 bytes", () => {
    const filler = "plain prose about document formats. ".repeat(40);
    const body = filler + "a %PDF- marker appears late in this text, well past the header window";
    assert.doesNotThrow(() => assertNotPdf(body));
    assert.doesNotThrow(() => assertNotPdf("just some plain text without any marker at all"));
  });

  it("stops reading a remote response once its download limit is exceeded", async () => {
    const originalFetch = globalThis.fetch;
    let pulls = 0;
    let cancelled = false;
    const body = new ReadableStream<Uint8Array>(
      {
        pull(controller) {
          pulls += 1;
          if (pulls === 1) controller.enqueue(new Uint8Array(240_001).fill(0x61));
          else {
            controller.enqueue(new Uint8Array([0x61]));
            controller.close();
          }
        },
        cancel() {
          cancelled = true;
        },
      },
      { highWaterMark: 0 },
    );
    globalThis.fetch = async () =>
      new Response(body, { headers: { "content-type": "text/plain" } });
    try {
      await assert.rejects(
        fetchRemoteDocument("https://1.1.1.1/large.txt"),
        /supported import size/,
      );
      assert.equal(pulls, 1, "the response reader should stop after the oversized chunk");
      assert.equal(
        cancelled,
        true,
        "the response stream should be cancelled after the limit is reached",
      );
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("rejects oversized documents instead of silently truncating", async () => {
    await assert.rejects(
      ingestText({ title: "big", body: "x".repeat(70_000), sourceType: "markdown" }),
      /exceeds the supported import size/,
    );
  });

  it("converts HTML to text instead of indexing markup", () => {
    const html = "<!doctype html><html><head><title>T</title><style>body{color:red}</style></head><body><h1>Hello</h1><p>World &amp; friends</p><script>alert(1)</script></body></html>";
    const text = htmlToText(html);
    assert.ok(text.includes("Hello"));
    assert.ok(text.includes("World & friends"));
    assert.ok(!text.includes("alert"), text);
    assert.ok(!text.includes("<"), text);
  });
});

describe("GitHub repository file names survive raw URL construction", () => {
  it("imports a tree entry containing hash, percent and spaces instead of treating them as URL syntax", async () => {
    const original = globalThis.fetch;
    const seen: string[] = [];
    const commit = "a".repeat(40);
    const treeSha = "b".repeat(40);
    const body = "Repository source text must preserve special characters in file names. ".repeat(3);
    globalThis.fetch = async (input) => {
      const url = new URL(String(input));
      seen.push(url.href);
      if (url.pathname === "/repos/probe/special-paths/commits/main") return Response.json({ sha: commit, commit: { tree: { sha: treeSha } } });
      if (url.hostname === "api.github.com" && url.pathname.endsWith(`/git/trees/${treeSha}`)) return Response.json({ sha: treeSha, tree: [{ path: "docs/hash#percent% space.md", type: "blob", size: body.length }] });
      if (url.hostname === "raw.githubusercontent.com" && url.pathname === `/probe/special-paths/${commit}/docs/hash%23percent%25%20space.md` && !url.hash) return new Response(body);
      throw new Error(`unexpected URL ${url.href}`);
    };
    try {
      const { ingestFromUrl } = await import("./ingest.server.ts");
      const result = await ingestFromUrl("https://github.com/probe/special-paths/tree/main");
      assert.equal(result.ingested, 1, JSON.stringify(seen));
      assert.equal(result.skipped, 0);
      const { getDocumentBySlug } = await import("./store.server.ts");
      const stored = await getDocumentBySlug(result.titles[0]!);
      assert.equal(stored?.body, body.trim());
      assert.equal(stored?.source_uri, `https://github.com/probe/special-paths/blob/${commit}/docs/hash%23percent%25%20space.md`);
      assert.equal(stored?.origin_ref, `main@${commit.slice(0, 7)}`);
    } finally { globalThis.fetch = original; }
  });
});

it("normalizes mixed-case HTML media types before real storage ingestion", async () => {
 const original=globalThis.fetch;
 const {ingestFromUrl}=await import("./ingest.server.ts");
 const {getDocumentBySlug}=await import("./store.server.ts");
 globalThis.fetch=async()=>new Response('<section><h1>Media type normalization</h1><p>Useful document text remains available after stripping markup and script content.</p><script>UNWANTED_PAYLOAD()</script></section>',{headers:{"Content-Type":"Text/HTML; Charset=UTF-8"}});
 try {
 const result=await ingestFromUrl("https://1.1.1.1/mixed-html");
 const doc=await getDocumentBySlug(result.titles[0]!);
 assert.ok(doc?.body.includes("Useful document"));
 assert.ok(!doc?.body.includes("UNWANTED_PAYLOAD"),doc?.body);
 assert.ok(!doc?.body.includes("<section>"),doc?.body);
 } finally {globalThis.fetch=original;}
});

it("stores the same prioritized files from a large real repository ingest",async()=>{
 const original=globalThis.fetch;const {ingestFromUrl}=await import('./ingest.server.ts');const {getDocumentBySlug}=await import('./store.server.ts');const {filterGithubTree}=await import('./github.ts');
 const commit='c'.repeat(40);const treeSha='d'.repeat(40);
 const tree=Array.from({length:20000},(_,i)=>({path:`${i%3?'src':'docs'}/section-${(i*7919)%20000}/module-${i}.${i%7?'ts':'md'}`,type:'blob',size:200}));
 globalThis.fetch=async(input)=>{const url=String(input);if(url.endsWith('/commits/main'))return Response.json({sha:commit,commit:{tree:{sha:treeSha}}});if(url.includes('/git/trees/'))return Response.json({sha:treeSha,tree});if(url==='https://api.github.com/repos/probe/priority')return Response.json({default_branch:'main'});if(url.startsWith(`https://raw.githubusercontent.com/probe/priority/${commit}/`))return new Response('Repository import preserves prioritized source files and all stored metadata. '.repeat(2));throw new Error(`unexpected ${url}`);};
 try {const result=await ingestFromUrl('https://github.com/probe/priority');assert.equal(result.titles.length,48);const paths=[];for(const slug of result.titles){const doc=await getDocumentBySlug(slug);assert.ok(doc?.body.includes('Repository import preserves'));paths.push(doc?.source_uri?.split(`/${commit}/`)[1]);}assert.deepEqual(paths,filterGithubTree(tree).map(e=>e.path));}finally{globalThis.fetch=original;}
});

describe("html extraction keeps code samples usable", () => {
  it("keeps the indentation that decides what a Python sample does", () => {
    const html = `<html><body><p>Install it first.</p><pre><code>def restart(name):
    if not name:
        return None
    return name.strip()</code></pre><p>Then run it.</p></body></html>`;
    const text = htmlToText(html);
    assert.ok(
      text.includes("def restart(name):\n    if not name:\n        return None\n    return name.strip()"),
      `code sample lost its nesting: ${JSON.stringify(text)}`,
    );
    assert.ok(text.startsWith("Install it first."), text);
    assert.ok(text.endsWith("Then run it."), text);
  });

  it("decodes entities inside a code sample without collapsing its spaces", () => {
    const html = `<pre><code>if a &lt; b:\n    print("x &amp; y")</code></pre>`;
    const text = htmlToText(html);
    assert.ok(text.includes('if a < b:\n    print("x & y")'), `code sample lost its text: ${JSON.stringify(text)}`);
  });

  it("decodes numeric and typographic entities instead of importing them raw", () => {
    const text = htmlToText(
      "<p>it&#8217;s a test &#x2014; and a &rsquo;quote&rsquo; with a &mdash; dash &hellip; then more</p>",
    );
    assert.ok(!/&(#\d+|#x[0-9a-fA-F]+|[a-zA-Z]+);/.test(text), `entity survived into the text: ${JSON.stringify(text)}`);
    assert.ok(text.includes("it\u2019s a test \u2014 and a \u2019quote\u2019"), JSON.stringify(text));
    assert.ok(text.includes("\u2026"), JSON.stringify(text));
  });

  it("decodes entities inside a code sample that carries punctuation", () => {
    const text = htmlToText(`<pre><code>const s = "don&#8217;t";\n  if (a &lt; b) go();</code></pre>`);
    assert.ok(text.includes('const s = "don\u2019t";\n  if (a < b) go();'), JSON.stringify(text));
  });

  it("leaves an escaped entity escaped rather than decoding it twice", () => {
    const text = htmlToText("<p>write &amp;lt;div&amp;gt; to mean a literal tag</p>");
    assert.ok(text.includes("&lt;div&gt;"), JSON.stringify(text));
    assert.ok(!text.includes("<div>"), JSON.stringify(text));
  });

  it("keeps a comparison in a code sample instead of eating the rest of the line", () => {
    const text = htmlToText("<pre>if (a < b) { x(); }\nreturn a;</pre>");
    assert.ok(text.includes("if (a < b) { x(); }"), `code sample lost its comparison: ${JSON.stringify(text)}`);
    assert.ok(text.includes("return a;"), JSON.stringify(text));
  });

  it("keeps a comparison in prose instead of eating the words between two signs", () => {
    const text = htmlToText("<p>5 < 6 and 7 > 4, so the range holds</p>");
    assert.ok(text.includes("5 < 6 and 7 > 4"), `prose lost its comparison: ${JSON.stringify(text)}`);
    assert.ok(text.includes("range holds"), JSON.stringify(text));
  });

  it("still collapses prose runs of spaces and keeps blocks on separate lines", () => {
    const text = htmlToText(`<p>one    two</p><p>three</p>`);
    assert.ok(text.includes("one two"), text);
    assert.ok(!text.includes("one    two"), text);
    assert.ok(/\n\s*three/.test(text), text);
  });
});
