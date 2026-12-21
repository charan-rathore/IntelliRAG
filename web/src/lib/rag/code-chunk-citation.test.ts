import './testing/isolated-pglite-dir.mjs';
import './testing/close-database.mjs';
import { it } from 'node:test';
import assert from 'node:assert/strict';

// The code chunker repeats a file's import lines at the top of every chunk after
// the first, so each chunk reads with its context. Those lines are not next to
// the function in the file, so the chunk was never found in the document: no
// offset, and every citation into the second and later functions was refused.
it('a citation into a later function of a code file resolves, and the repeated imports are never marked', async (t) => {
  const env = process.env;
  process.env = { PATH: env.PATH, HOME: env.HOME };
  t.after(() => { process.env = env; });
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('Unexpected provider request'); });
  const { ingestText } = await import('./ingest.server.ts');
  const { loadSearchableChunks, getDocumentById } = await import('./store.server.ts');
  const { documentRangeFromChunk } = await import('./source-excerpt.ts');

  const step = (n: number) =>
    `export function step${n}(input: number): number {\n${Array.from({ length: 30 }, (_, i) => `  const v${i} = input * ${i} + ${n}; // keep the arithmetic explicit for step ${n}`).join('\n')}\n  return input + ${n};\n}\n`;
  const body = `import { a } from "./a";\nimport { b } from "./b";\n\n${step(1)}\n${step(2)}\n${step(3)}`;
  const doc = await ingestText({
    title: 'steps.ts', body, sourceType: 'github', sourceUri: 'probe://code-offsets/steps.ts',
    filepath: 'steps.ts', language: 'typescript', chunkKind: 'code',
  });
  const stored = await getDocumentById(doc.id);
  assert.ok(stored);
  const rows = (await loadSearchableChunks({ kind: 'all' }))
    .filter((row) => row.chunk.document_id === doc.id)
    .sort((x, y) => x.chunk.ordinal - y.chunk.ordinal);
  assert.equal(rows.length, 3, 'one chunk per function');

  for (const { chunk } of rows.slice(1)) {
    assert.ok(chunk.text.startsWith('import { a }'), 'later chunks carry the repeated imports');
    assert.equal(typeof chunk.char_start, 'number', `chunk ${chunk.ordinal} carries no offset`);
    const name = `return input + ${chunk.ordinal + 1};`;
    const at = chunk.text.indexOf(name);
    const range = documentRangeFromChunk(chunk, stored!, { chunkId: chunk.id, start: at, end: at + name.length });
    assert.ok(range, `a citation into chunk ${chunk.ordinal} is refused`);
    assert.equal(stored!.body.slice(range!.start, range!.end), name, 'the citation marks the cited line in the file');
    // The repeated imports sit at the top of the file, not before this function,
    // so a citation into them cannot be verified here and is refused.
    const imports = documentRangeFromChunk(chunk, stored!, { chunkId: chunk.id, start: 0, end: 10 });
    assert.equal(imports, null, 'the repeated import lines must not be marked before this function');
  }
});
