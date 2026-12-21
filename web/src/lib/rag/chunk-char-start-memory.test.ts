import { it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';

const squash = (text: string) => text.replace(/\s+/g, ' ').trim();

// The serverless store (no DATABASE_URL) keeps its own copy of replaceChunks.
// The durable store finds each chunk with whitespace compared like for like;
// this copy searched the raw text, so a chunk spanning a paragraph break had no
// offset and every citation into it was refused.
it('the serverless memory store gives every multi-paragraph chunk an offset that maps back', async (t) => {
  const env = process.env;
  const g = globalThis as typeof globalThis & { __intelliragMemory?: unknown; __intelliragSuggestions?: unknown };
  const previous = { memory: g.__intelliragMemory, suggestions: g.__intelliragSuggestions };
  // Keep the shared /tmp sidecars out of this test.
  const sidecars = new Set(['/tmp/intellirag-memory.json', '/tmp/intellirag-suggested-questions.json']);
  const write = fs.writeFileSync;
  const read = fs.readFileSync;
  const writeSpy = t.mock.method(fs, 'writeFileSync', ((file, data, ...rest) => (sidecars.has(String(file)) ? undefined : write(file, data, ...rest))) as typeof fs.writeFileSync);
  const readSpy = t.mock.method(fs, 'readFileSync', ((file, ...rest) => {
    if (sidecars.has(String(file))) throw new Error('no sidecar in this test');
    return read(file, ...rest);
  }) as typeof fs.readFileSync);
  syncBuiltinESMExports();
  t.after(() => {
    process.env = env;
    g.__intelliragMemory = previous.memory;
    g.__intelliragSuggestions = previous.suggestions;
    writeSpy.mock.restore();
    readSpy.mock.restore();
    syncBuiltinESMExports();
  });
  process.env = { PATH: env.PATH, HOME: env.HOME, VERCEL: '1' };
  g.__intelliragMemory = { documents: [], chunks: [], traces: [] };
  g.__intelliragSuggestions = { rows: [] };
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('Unexpected provider request'); });

  const { ingestText } = await import('./ingest.server.ts');
  const { loadSearchableChunks, getDocumentById } = await import('./store.server.ts');
  const { documentRangeFromChunk } = await import('./source-excerpt.ts');
  const { vercelWithoutDatabase } = await import('../db.ts');
  assert.equal(vercelWithoutDatabase(), true, 'this test exercises the memory store');

  // The same fixture chunk-char-start-multiparagraph.test.ts runs against Postgres.
  const repeated = 'The retry limit is 4 attempts per job.';
  const filler = (n: number) =>
    `Section ${n}: the collector batches writes and flushes them on a timer so a slow disk does not stall the ingest path, and it records the batch size it observed so the next run can pick a window that fits.`;
  const parts: string[] = [];
  for (let n = 1; n <= 40; n += 1) {
    parts.push(filler(n));
    if (n % 5 === 0) parts.push(repeated);
  }
  const body = parts.join('\n\n');

  const doc = await ingestText({ title: 'Offsets across paragraphs', body, sourceType: 'markdown', sourceUri: 'probe://char-start/memory' });
  const stored = await getDocumentById(doc.id);
  assert.ok(stored);
  const rows = (await loadSearchableChunks({ kind: 'all' })).filter((row) => row.chunk.document_id === doc.id);
  assert.equal(rows.length, 5);
  let spanning = 0;
  for (const { chunk } of rows) {
    if (/\n\n/.test(chunk.text)) spanning += 1;
    assert.equal(typeof chunk.char_start, 'number', `chunk ${chunk.ordinal} carries no offset`);
    const start = chunk.char_start!;
    assert.equal(squash(stored!.body.slice(start, start + chunk.text.length)), squash(chunk.text));
    const inner = Math.min(40, chunk.text.length);
    const range = documentRangeFromChunk(chunk, stored!, { chunkId: chunk.id, start: 0, end: inner });
    assert.ok(range, `chunk ${chunk.ordinal} refuses a citation`);
    assert.equal(squash(stored!.body.slice(range!.start, range!.end)), squash(chunk.text.slice(0, inner)));
  }
  assert.ok(spanning >= 1, 'the fixture has a chunk spanning a paragraph break');
});
