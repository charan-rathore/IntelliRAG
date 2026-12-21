import { it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';

// The idf a follow-up question is read with (session-intent.ts) is cached per
// corpus. Its key was the chunk count, the joined id length and the first and
// last chunk ids, so re-importing a document whose chunks sort into the middle
// kept serving the idf of the old text.
it('re-importing a document in the middle of a corpus refreshes the session idf', async (t) => {
  const env = process.env;
  const g = globalThis as typeof globalThis & { __intelliragMemory?: unknown; __intelliragSuggestions?: unknown };
  const previous = { memory: g.__intelliragMemory, suggestions: g.__intelliragSuggestions };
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
  const { upsertDocument } = await import('./store.server.ts');
  const { sessionIdf } = await import('./retrieve.server.ts');

  const corpusId = 'probe-session-idf';
  const para = (topic: string, n: number) => `${topic} paragraph ${n}: ${'the collector batches writes and flushes them on a timer so a slow disk does not stall the ingest path. '.repeat(14)}`;
  const doc = (topic: string, parts: number) => Array.from({ length: parts }, (_, n) => para(topic, n)).join('\n\n');
  // A and C have three chunks, B has two, so B's chunks sort between them by ordinal.
  await upsertDocument({ title: 'A', body: doc('alpha', 3), sourceType: 'markdown', sourceUri: 'probe://a', corpusId });
  await upsertDocument({ title: 'B', body: doc('bravo', 2), sourceType: 'markdown', sourceUri: 'probe://b', corpusId });
  await upsertDocument({ title: 'C', body: doc('charlie', 3), sourceType: 'markdown', sourceUri: 'probe://c', corpusId });

  const before = await sessionIdf(corpusId);
  assert.ok(before.has('bravo'));
  assert.equal(before.has('zebracorn'), false);

  // Same chunk count, new words.
  await upsertDocument({ title: 'B', body: doc('zebracorn', 2), sourceType: 'markdown', sourceUri: 'probe://b', corpusId });
  const after = await sessionIdf(corpusId);
  assert.ok(after.has('zebracorn'), 'the idf still reflects the old text of B');
  assert.equal(after.has('bravo'), false);
});
