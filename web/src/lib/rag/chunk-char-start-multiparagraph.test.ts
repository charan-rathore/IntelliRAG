import './testing/isolated-pglite-dir.mjs';
import './testing/close-database.mjs';
import { it } from 'node:test';
import assert from 'node:assert/strict';

const squash = (text: string) => text.replace(/\s+/g, ' ').trim();

it('every chunk on a multi-paragraph document carries an offset, paragraph breaks included', async (t) => {
  const env = process.env;
  process.env = { PATH: env.PATH, HOME: env.HOME };
  t.after(() => { process.env = env; });
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('Unexpected provider request'); });
  const { ingestText } = await import('./ingest.server.ts');
  const { loadSearchableChunks, getDocumentById } = await import('./store.server.ts');
  const { documentRangeFromChunk } = await import('./source-excerpt.ts');

  // 8,469 characters: 40 paragraphs with a repeated sentence every fifth one.
  // The chunker joins an overlap tail to the next piece with its own separator,
  // so a chunk spanning a paragraph break is not a literal slice of the body.
  const repeated = 'The retry limit is 4 attempts per job.';
  const filler = (n: number) =>
    `Section ${n}: the collector batches writes and flushes them on a timer so a slow disk does not stall the ingest path, and it records the batch size it observed so the next run can pick a window that fits.`;
  const parts: string[] = [];
  for (let n = 1; n <= 40; n += 1) {
    parts.push(filler(n));
    if (n % 5 === 0) parts.push(repeated);
  }
  const body = parts.join('\n\n');

  const doc = await ingestText({ title: 'Offsets across paragraphs', body, sourceType: 'markdown', sourceUri: 'probe://char-start/paragraphs' });
  const stored = await getDocumentById(doc.id);
  assert.ok(stored);
  const rows = (await loadSearchableChunks({ kind: 'all' })).filter((row) => row.chunk.document_id === doc.id);
  assert.equal(rows.length, 5, 'the regression fixture chunks into five pieces');

  let spanning = 0;
  for (const { chunk } of rows) {
    assert.equal(typeof chunk.char_start, 'number', `chunk ${chunk.ordinal} carries no offset`);
    const start = chunk.char_start!;
    if (/\n\n/.test(chunk.text)) spanning += 1;

    // The offset points at the chunk's first character in the document, and the
    // passage there is the chunk's text once whitespace is compared like for like.
    assert.equal(squash(stored!.body.slice(start, start + chunk.text.length)), squash(chunk.text), `chunk ${chunk.ordinal} offset does not land on its text`);

    // A citation measured inside the chunk resolves to the same words in the document.
    const inner = Math.min(40, chunk.text.length);
    const range = documentRangeFromChunk(chunk, stored!, { chunkId: chunk.id, start: 0, end: inner });
    assert.ok(range, `chunk ${chunk.ordinal} refuses a citation`);
    assert.equal(squash(stored!.body.slice(range!.start, range!.end)), squash(chunk.text.slice(0, inner)));
  }
  assert.ok(spanning >= 1, 'no chunk in the fixture spans a paragraph break');
});
