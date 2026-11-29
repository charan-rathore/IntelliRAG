import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { answerHints, packByAnchors, sentenceUnits } from './anchor-pack.ts';
import { coverageTerms } from './coverage-pack.ts';
import { buildIdf } from './ranking.ts';
import { estimateTokens } from './text.ts';
import type { RetrievedChunk } from './types.ts';

const mk = (id: string, text: string, score: number, rank: number): RetrievedChunk => ({
  chunkId: id, documentId: 'doc', slug: 'doc', title: 'README', text, heading: null, score, rank,
  retriever: 'keyword', tokenCount: estimateTokens(text), indexedAt: null, embeddingModel: null,
  filepath: 'readme.md', language: null, symbol: null, chunkKind: 'prose', corpusId: 'c',
});

const filler = (word: string, n: number) => `${word} `.repeat(n).trim() + '.';
const a = mk('doc:0', [
  'Use concurrency to limit simultaneous tasks.',
  filler('history', 120),
  'Set autoStart to false to enqueue without starting.',
].join('\n\n'), 0.6, 1);
const b = mk('doc:1', [
  filler('unrelated', 60),
  'For servers you probably want a Redis backed shared limiter across processes.',
].join('\n\n'), 0.2, 2);
const idf = buildIdf([a, b].map((c) => c.text));

it('keeps every packed passage verbatim text of its source', () => {
  const { packed } = packByAnchors({ pool: [a, b], primary: new Set(['doc:0', 'doc:1']), terms: coverageTerms('How do we share one limit across server processes with concurrency?'), idf, budget: 600, query: 'How do we share one limit across server processes with concurrency?', seed: ['doc:0'] });
  assert.ok(packed.length > 0);
  for (const p of packed) {
    const src = (p.chunkId === 'doc:0' ? a : b).text;
    for (const piece of p.text.split('\n')) assert.ok(src.includes(piece), `${p.chunkId} piece is not verbatim`);
  }
});

it('never exceeds the token budget', () => {
  for (const budget of [80, 200, 600, 2000]) {
    const { packed, report } = packByAnchors({ pool: [a, b], primary: new Set(['doc:0', 'doc:1']), terms: coverageTerms('concurrency redis server'), idf, budget, query: 'concurrency redis server' });
    assert.ok(report.usedTokens <= budget, `used ${report.usedTokens} > ${budget}`);
    assert.ok(packed.reduce((n, c) => n + estimateTokens(c.text), 0) <= budget + packed.length);
  }
});

it('keeps the seeded top supported chunk whole', () => {
  const { packed } = packByAnchors({ pool: [a, b], primary: new Set(['doc:0', 'doc:1']), terms: coverageTerms('concurrency'), idf, budget: 600, query: 'What does concurrency limit?', seed: ['doc:0'] });
  const seed = packed.find((c) => c.chunkId === 'doc:0');
  assert.equal(seed?.text, a.text);
});

it('packs no duplicate source twice', () => {
  const { packed } = packByAnchors({ pool: [a, b], primary: new Set(['doc:0', 'doc:1']), terms: coverageTerms('concurrency server redis limit'), idf, budget: 2000, query: 'concurrency server redis limit', seed: ['doc:0'] });
  assert.equal(new Set(packed.map((c) => c.chunkId)).size, packed.length);
});

it('lets a secondary source in only to cover a term nothing packed covers', () => {
  const q = coverageTerms('How do we share one limit across server processes?');
  const { packed } = packByAnchors({ pool: [a, b], primary: new Set(['doc:0']), terms: q, idf, budget: 400, query: 'How do we share one limit across server processes?', seed: ['doc:0'] });
  const secondary = packed.find((c) => c.chunkId === 'doc:1');
  if (secondary) {
    assert.match(secondary.text, /Redis|server|processes/);
    assert.doesNotMatch(secondary.text, /unrelated/, 'secondary sources earn no credit for filler');
  }
});

it('detects answer-type anchors from the question wording', () => {
  assert.deepEqual(answerHints('How many tasks can run at once?').numeric, true);
  assert.deepEqual(answerHints('Which function pauses the queue?').named, true);
  assert.deepEqual(answerHints('What does the README say?').numeric, false);
});

it('splits long prose into sentences but keeps fences whole', () => {
  const long1 = 'After words here the sentence keeps going well past forty tokens so it must be split at the boundary.';
  const long2 = 'More words here that also carry on for long enough to matter for the splitter.';
  const fenced = 'Intro line.\n\n```js\nconst a = 1. Still code.\n```\n\n' + long1 + ' ' + long2;
  const units = sentenceUnits(fenced);
  assert.ok(units.some((u) => u.includes('Still code')), 'fenced block kept whole');
  assert.ok(units.some((u) => u === long1), 'first long sentence split out');
  assert.ok(units.some((u) => u === long2), 'second long sentence split out');
});
