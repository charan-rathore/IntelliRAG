import './testing/isolated-pglite-dir.mjs';
import './testing/close-database.mjs';
import { it } from 'node:test';
import assert from 'node:assert/strict';

it('stores each chunk offset so a citation can open the document passage', async (t) => {
  const env = process.env;
  process.env = { PATH: env.PATH, HOME: env.HOME };
  t.after(() => { process.env = env; });
  const network = t.mock.method(globalThis, 'fetch', async () => { throw new Error('Unexpected provider request'); });
  const { ingestText } = await import('./ingest.server.ts');
  const { loadSearchableChunks, getDocumentById, getChunkForCitation } = await import('./store.server.ts');
  const { documentRangeFromChunk } = await import('./source-excerpt.ts');

  const body = [
    'Run the collector before the first query.',
    '',
    '## Limits',
    '',
    'The retry limit is 4 attempts per job.',
    '',
    'A cold start may take ten seconds.',
  ].join('\n');
  const doc = await ingestText({ title: 'Offsets', body, sourceType: 'markdown', sourceUri: 'probe://char-start/offsets' });
  const stored = await getDocumentById(doc.id);
  assert.ok(stored);

  const rows = (await loadSearchableChunks({ kind: 'all' })).filter((row) => row.chunk.document_id === doc.id);
  assert.ok(rows.length > 0);
  for (const { chunk } of rows) {
    assert.equal(typeof chunk.char_start, 'number', `chunk ${chunk.ordinal} has no stored offset`);
    assert.equal(stored!.body.slice(chunk.char_start!, chunk.char_start! + chunk.text.length), chunk.text);
  }

  const target = rows.map((row) => row.chunk).find((chunk) => chunk.text.includes('retry limit is 4'));
  assert.ok(target);
  const chunk = await getChunkForCitation(target.id);
  assert.ok(chunk);
  const inside = chunk!.text.indexOf('retry limit is 4');
  const range = documentRangeFromChunk(chunk!, stored!, { chunkId: chunk!.id, start: inside, end: inside + 'retry limit is 4'.length });
  assert.ok(range);
  assert.equal(stored!.body.slice(range!.start, range!.end), 'retry limit is 4');
  assert.equal(network.mock.callCount(), 0);
});
