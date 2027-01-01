import { it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// A generated answer is labelled "grounded" ("Cited answer: every sentence
// points at a passage") only when it actually cites a passage it was given.
// Citation recall in ALCE (Gao et al., 2023) scores an uncited statement 0,
// and a citation number with no passage behind it cites nothing.
it('a generated answer is grounded only when it cites a passage that was retrieved', async (t) => {
  const env = process.env;
  const graphDir = fs.mkdtempSync(path.join(os.tmpdir(), 'intellirag-grounding-'));
  const g = globalThis as typeof globalThis & { __intelliragMemory?: unknown; __intelliragSuggestions?: unknown; __intelliragGraph?: unknown };
  const previous = { memory: g.__intelliragMemory, suggestions: g.__intelliragSuggestions, graph: g.__intelliragGraph };
  t.after(() => {
    process.env = env;
    g.__intelliragMemory = previous.memory;
    g.__intelliragSuggestions = previous.suggestions;
    g.__intelliragGraph = previous.graph;
    fs.rmSync(graphDir, { recursive: true, force: true });
  });
  // Serverless memory store: no dense retrieval, so the only provider call is generation.
  process.env = { PATH: env.PATH, HOME: env.HOME, VERCEL: '1', INTELLIRAG_KEEP: "1", OPENROUTER_API_KEY: 'test-key', INTELLIRAG_GRAPH_PATH: path.join(graphDir, 'graph.json') };
  g.__intelliragMemory = { documents: [], chunks: [], traces: [] };
  g.__intelliragSuggestions = { rows: [] };
  delete g.__intelliragGraph;

  let reply = '';
  t.mock.method(globalThis, 'fetch', async (url: unknown) => {
    if (!String(url).startsWith('https://openrouter.ai/api/v1/chat')) throw new Error(`Unexpected request ${String(url)}`);
    const frame = { choices: [{ delta: { content: reply }, finish_reason: 'stop' }] };
    return new Response(`data: ${JSON.stringify(frame)}\n\ndata: [DONE]\n\n`, { status: 200, headers: { 'content-type': 'text/event-stream' } });
  });
  const { runQueryStream } = await import('./query.server.ts');
  const ask = async (answer: string, question = 'What caused the Kubernetes pod scheduling failures?') => {
    reply = answer;
    let done: Record<string, unknown> | null = null;
    let packed = 0;
    await runQueryStream({ question, skipCache: true }, (event) => {
      if (event.type === 'sources') packed = event.chunks.length;
      if (event.type === 'done' || event.type === 'error') done = { ...(event as unknown as Record<string, unknown>), packed };
    });
    assert.ok(done && (done as { type: string }).type === 'done', 'the query completed');
    return done as unknown as { packed: number; coverage: string; refused: boolean; citations: Array<{ sourceIndex: number }>; invalidCitations?: number[] };
  };

  const cited = await ask('Pods stayed Pending because no single node had enough free CPU and memory [Source 1].');
  assert.equal(cited.coverage, 'grounded');
  assert.deepEqual(cited.citations.map((c) => c.sourceIndex), [1]);

  const uncited = await ask('Pods stayed Pending because no single node had enough free CPU and memory.');
  assert.notEqual(uncited.coverage, 'grounded', 'an answer with no citation cannot claim every sentence points at a passage');
  assert.equal(uncited.refused, false);

  const fabricated = await ask('Pods stayed Pending because no single node had enough free CPU and memory [Source 9].');
  assert.notEqual(fabricated.coverage, 'grounded', 'Source 9 was never retrieved');
  assert.deepEqual(fabricated.invalidCitations, [9]);

  const mixed = await ask('Pods stayed Pending [Source 1]. A taint blocked node B [Source 9].');
  assert.notEqual(mixed.coverage, 'grounded', 'one claim cites a passage that does not exist');
  assert.deepEqual(mixed.citations.map((c) => c.sourceIndex), [1]);
  assert.deepEqual(mixed.invalidCitations, [9]);

  const grouped = await ask(
    'Both are a thundering herd on a shared resource [Source 1, 2].',
    'What underlying failure pattern is shared by a Redis cache stampede and database connection pool exhaustion?',
  );
  assert.ok(grouped.packed >= 2, 'the fixture question packs two passages');
  assert.equal(grouped.coverage, 'grounded');
  assert.deepEqual(grouped.citations.map((c) => c.sourceIndex), [1, 2], 'a grouped citation cites both passages');

  for (const refusal of ['**Not in the indexed corpus.**', 'The sources do not cover this. Not in the indexed corpus.']) {
    const refused = await ask(refusal);
    assert.equal(refused.refused, true, `refusal not recognised: ${refusal}`);
    assert.equal(refused.coverage, 'refused');
    assert.deepEqual(refused.citations, []);
  }
});
