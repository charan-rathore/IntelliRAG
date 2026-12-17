import './testing/isolated-pglite-dir.mjs';
import './testing/close-database.mjs';
import { it } from 'node:test';
import assert from 'node:assert/strict';

/**
 * The search bar caches a built index per corpus, so it has to notice when the
 * corpus changed. Re-ingesting an identical body under a new title or path is a
 * supported in-place refresh: the document keeps its id and its chunks, the
 * content hash does not move, and only the label changes. A cache that keys on
 * the corpus's shape and text serves the old label from then on, so a visitor
 * searching for a document they just renamed gets the name it no longer has.
 */
it('search results carry a renamed document\'s new title', async (t) => {
  const env = process.env;
  process.env = { PATH: env.PATH, HOME: env.HOME };
  t.after(() => { process.env = env; });
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('Unexpected provider request'); });
  const { ingestText } = await import('./ingest.server.ts');
  const { searchCorpus } = await import('./search.server.ts');

  // No markdown heading: the title comes from the ingest argument, which is the
  // label this test renames.
  const body = [
    'Before draining a worker, pause the queue and wait for the supervisor approval.',
    '',
    'The drain timeout is four minutes and the retry limit is four attempts.',
  ].join('\n');
  const first = await ingestText({
    title: 'Queue pause runbook',
    body,
    sourceType: 'github',
    sourceUri: 'probe://search-cache/queue-pause',
    slugHint: 'queue-pause',
  });
  const before = await searchCorpus({ q: 'supervisor approval drain', corpus: first.corpusId });
  assert.ok(before.results.length > 0, 'the first search found nothing to cache');
  assert.equal(before.results[0]!.title, 'Queue pause runbook');

  await ingestText({
    title: 'Queue pause runbook (revised)',
    body,
    sourceType: 'github',
    sourceUri: 'probe://search-cache/queue-pause',
    slugHint: 'queue-pause',
  });
  const after = await searchCorpus({ q: 'supervisor approval drain', corpus: first.corpusId });
  assert.ok(after.results.length > 0, 'the second search found nothing');
  assert.equal(after.results[0]!.title, 'Queue pause runbook (revised)');
});
