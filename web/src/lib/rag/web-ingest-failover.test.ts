import './testing/isolated-pglite-dir.mjs';
import './testing/close-database.mjs';
import { it } from 'node:test';
import assert from 'node:assert/strict';
import { fetchWebPage } from './ingest.server.ts';

// With Firecrawl configured, a Firecrawl outage falls back to a plain fetch.
// The fallback cannot render JavaScript, so on a client-rendered page it reads
// an app shell. That shell must not be imported as if it were the page, and a
// fallback that did work must say Firecrawl was skipped.
const env = { FIRECRAWL_API_KEY: 'fc-secret-key' };
const url = 'https://1.1.1.1/docs/app';
const shell = '<!doctype html><html><head><title>Docs</title></head><body><div id="root"></div><noscript>You need to enable JavaScript to run this app.</noscript></body></html>';
const article = `<!doctype html><html><body><article><h1>Retries</h1>${'<p>The worker retries a failed job four times with exponential backoff, then moves it to the dead-letter queue for an operator to inspect.</p>'.repeat(3)}</article></body></html>`;

function serve(page: string) {
  return async (input: unknown) => {
    const target = String(input);
    if (target.startsWith('https://api.firecrawl.dev')) return new Response('{"error":"Payment required"}', { status: 402 });
    if (target.startsWith(url)) return new Response(page, { status: 200, headers: { 'content-type': 'text/html' } });
    throw new Error(`Unexpected request ${target}`);
  };
}

it('a Firecrawl outage on a JavaScript-rendered page fails visibly instead of importing the empty shell', async (t) => {
  t.mock.method(globalThis, 'fetch', serve(shell));
  await assert.rejects(fetchWebPage(url, env), (error: Error) => {
    assert.match(error.message, /Firecrawl credits are exhausted/);
    assert.match(error.message, /nothing was imported/i);
    assert.ok(!error.message.includes('fc-secret-key'));
    return true;
  });
});

it('a fallback that reads the page says Firecrawl was not used', async (t) => {
  t.mock.method(globalThis, 'fetch', serve(article));
  const page = await fetchWebPage(url, env);
  assert.equal(page.via, 'fetch');
  assert.match(page.body, /dead-letter queue/);
  assert.match(page.notice ?? '', /Firecrawl credits are exhausted/);
  assert.match(page.notice ?? '', /plain fetch/);
});

it('without Firecrawl configured there is nothing to fall back from, so no notice', async (t) => {
  t.mock.method(globalThis, 'fetch', serve(article));
  const page = await fetchWebPage(url, {});
  assert.equal(page.via, 'fetch');
  assert.equal(page.notice ?? null, null);
});
