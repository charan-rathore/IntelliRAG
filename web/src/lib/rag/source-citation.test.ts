import { it } from 'node:test';
import assert from 'node:assert/strict';
import { documentRangeFromChunk, excerptFromSource, excerptHref, sourceCitationSchema } from './source-excerpt.ts';

const body = [
  'Install the agent before the first run.',
  '',
  '## Retries',
  '',
  'The retry limit is 4 attempts per job. Overlapping neighbours repeat this sentence.',
  '',
  '## Overlap',
  '',
  'Overlapping neighbours repeat this sentence.',
].join('\n');

const doc = { id: 'doc-1', body, version: 3 };

it('a citation in chunk offsets refuses when the chunk has no stored offset', () => {
  // Before this change a chunk carried no document offset at all, so an answer
  // that cited chunk coordinates had nothing to resolve against: the request
  // had to be refused rather than answered against a guessed passage.
  const chunk = { document_id: 'doc-1', text: 'The retry limit is 4 attempts per job.', char_start: null };
  assert.equal(documentRangeFromChunk(chunk, doc, { chunkId: 'c1', start: 4, end: 15 }), null);
});

it('a citation in chunk offsets resolves to the document passage', () => {
  const chunkText = 'The retry limit is 4 attempts per job. Overlapping neighbours repeat this sentence.';
  const charStart = body.indexOf(chunkText);
  assert.ok(charStart > 0);
  const chunk = { document_id: 'doc-1', text: chunkText, char_start: charStart };
  const range = documentRangeFromChunk(chunk, doc, { chunkId: 'c1', start: 4, end: 15 });
  assert.deepEqual(range, { start: charStart + 4, end: charStart + 15 });
  const excerpt = excerptFromSource(doc, { slug: 's', documentId: 'doc-1', version: 3, start: range!.start, end: range!.end });
  assert.equal(excerpt?.text, 'retry limit');
  assert.equal(excerpt?.firstLine, 5);
  assert.equal(excerptHref('s', range!.start, range!.end, 3), `/sources/s?start=${charStart + 4}&end=${charStart + 15}&v=3`);
});

it('repeated text maps to the occurrence the chunk was cut from', () => {
  const second = 'Overlapping neighbours repeat this sentence.';
  const firstAt = body.indexOf(second);
  const secondAt = body.indexOf(second, firstAt + 1);
  assert.ok(secondAt > firstAt);
  const chunk = { document_id: 'doc-1', text: second, char_start: secondAt };
  const range = documentRangeFromChunk(chunk, doc, { chunkId: 'c2', start: 0, end: second.length });
  assert.equal(body.slice(range!.start, range!.end), second);
  assert.equal(range!.start, secondAt);
});

it('refuses when the document no longer holds the chunk where it was indexed', () => {
  const chunkText = 'The retry limit is 4 attempts per job.';
  const chunk = { document_id: 'doc-1', text: chunkText, char_start: 5 };
  assert.equal(documentRangeFromChunk(chunk, doc, { chunkId: 'c3', start: 0, end: 10 }), null);
});

it('refuses a range that does not fit inside the chunk, or another document', () => {
  const chunkText = 'The retry limit is 4 attempts per job.';
  const charStart = body.indexOf(chunkText);
  const chunk = { document_id: 'doc-1', text: chunkText, char_start: charStart };
  assert.equal(documentRangeFromChunk(chunk, doc, { chunkId: 'c4', start: 0, end: chunkText.length + 1 }), null);
  assert.equal(documentRangeFromChunk(chunk, doc, { chunkId: 'c5', start: 10, end: 10 }), null);
  assert.equal(documentRangeFromChunk({ ...chunk, document_id: 'doc-2' }, doc, { chunkId: 'c6', start: 0, end: 5 }), null);
});

it('rejects a citation body without a chunk id', () => {
  assert.equal(sourceCitationSchema.safeParse({ start: 0, end: 5 }).success, false);
  assert.equal(sourceCitationSchema.safeParse({ chunkId: 'c1', start: -1, end: 5 }).success, false);
  assert.equal(sourceCitationSchema.safeParse({ chunkId: 'c1', start: 0, end: 5 }).success, true);
});
