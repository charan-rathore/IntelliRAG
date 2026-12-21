import './testing/isolated-pglite-dir.mjs';
import './testing/close-database.mjs';
import { it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// The adversarial eval asks five fixed strings, and all five are refused. The
// same questions reworded reached an "ambiguous" verdict, which skipped the
// check that the source names what the question is about, and were answered
// by quoting unrelated runbooks.
it('a reworded off-corpus question is refused, not answered from a neighbouring runbook', async (t) => {
  const env = process.env;
  const graphDir = fs.mkdtempSync(path.join(os.tmpdir(), 'intellirag-reworded-'));
  process.env = { PATH: env.PATH, HOME: env.HOME, INTELLIRAG_GRAPH_PATH: path.join(graphDir, 'graph.json') };
  t.after(() => { process.env = env; fs.rmSync(graphDir, { recursive: true, force: true }); });
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('Unexpected provider request'); });
  const { runQueryStream } = await import('./query.server.ts');
  const ask = async (question: string) => {
    let done: { refused: boolean; coverage: string; evidence?: string } | null = null;
    await runQueryStream({ question, skipCache: true }, (event) => {
      if (event.type === 'done') done = event;
    });
    assert.ok(done, `no answer for ${question}`);
    return done as { refused: boolean; coverage: string; evidence?: string };
  };

  for (const question of ['Name the capital city of Mongolia.', 'How hot is it in Tokyo right now?']) {
    const answer = await ask(question);
    assert.equal(answer.refused, true, `answered instead of refusing: ${question}`);
    assert.equal(answer.coverage, 'refused');
  }

  // An ambiguous question about what the source does cover still gets passages.
  const inCorpus = await ask('Node B had 8 CPUs free, right?');
  assert.equal(inCorpus.refused, false, 'an in-corpus ambiguous question must not be refused');
});
