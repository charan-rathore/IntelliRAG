/** Real retrieval measurements, with optional paired OpenRouter generation.
 * Run from web: npx tsx scripts/repo-support-eval.ts
 * Cloud: node --env-file=.env.local --import tsx scripts/repo-support-eval.ts --generate
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { chunkDocument } from '../src/lib/rag/chunking';
import { retrieveFromRows, type SearchRow } from '../src/lib/rag/retrieve-core';
import { coverageTerms, packByCoverage } from '../src/lib/rag/coverage-pack';
import { packByAnchors } from '../src/lib/rag/anchor-pack';
import { buildIdf } from '../src/lib/rag/ranking';
import { BM25Index } from '../src/lib/rag/bm25';
import { GROUNDED_SYSTEM } from '../src/lib/rag/evidence';
import { localEmbed, localEmbedStatus, LOCAL_EMBED_MODEL } from '../src/lib/rag/local-embed.server';
import { SEED_DOCUMENTS } from '../src/lib/rag/corpus';
import { buildGeneratorContext } from './repo-support-eval-context.mjs';

const root = resolve(import.meta.dirname, '../../eval/repo-support');
const datasetText = readFileSync(root + '/dataset.json', 'utf8');
const dataset = JSON.parse(datasetText);
const hash = (s: string) => createHash('sha256').update(s).digest('hex');
// v2 datasets carry a sources array; a v1 single-source dataset is one entry.
const sources: Array<{ id: string; repo: string; revision: string; path: string; fixture?: string; sha256: string; license: string }> =
  dataset.sources ?? [{ id: 'p-queue', repo: dataset.source.repo, revision: dataset.source.revision, path: dataset.source.path, fixture: 'p-queue.md', sha256: dataset.source.sha256, license: dataset.source.license }];
const docs = sources.map(src => {
  const body = readFileSync(`${root}/fixtures/${src.fixture ?? src.id + '.md'}`, 'utf8');
  if (hash(body) !== src.sha256) throw Error(`Frozen source hash mismatch: ${src.id}`);
  return { slug: src.id, title: src.id === 'p-queue' ? 'p-queue README' : src.id, body, filepath: src.path };
});
const source = docs.map(d => d.body).join('\n\n');
// Integrity: every annotated evidence quote must exist in the frozen corpus.
const corpusText = docs.map(d => d.body).join('\n');
for (const item of dataset.cases) for (const e of item.evidence) {
  if (!corpusText.includes(e.quote)) throw Error(`Evidence quote not found in frozen corpus: ${item.id}`);
}
const normalize = (s: string) => s.replace(/\s+/g, ' ').trim();
const generate = process.argv.includes('--generate');
const distractors = process.argv.includes('--distractors');
const dense = process.argv.includes('--dense');
const model = process.env.EVAL_MODEL || 'google/gemini-3.7-flash';
const cap = Number(process.env.EVAL_MAX_USD);
if (generate && (!process.env.OPENROUTER_API_KEY || !Number.isFinite(cap) || cap <= 0)) {
  throw Error('Cloud runs require OPENROUTER_API_KEY and an explicit positive EVAL_MAX_USD. No requests sent.');
}
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const out = resolve(process.env.EVAL_OUTPUT || root + '/runs/' + stamp);
mkdirSync(out, { recursive: true });
const git = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const dirty = Boolean(execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8' }).trim());
const codeHashes = Object.fromEntries(['scripts/repo-support-eval.ts', 'src/lib/rag/chunking.ts', 'src/lib/rag/retrieve-core.ts', 'src/lib/rag/ranking.ts', 'src/lib/rag/evidence.ts'].map(p => [p, hash(readFileSync(resolve(import.meta.dirname, '..', p), 'utf8'))]));
const report: any = { protocol: dataset.version, at: new Date().toISOString(), git, dirty, codeHashes, datasetHash: hash(datasetText), distractors,
  source: dataset.source, runtime: { node: process.version, platform: process.platform, arch: process.arch },
  generation: generate ? { requestedModel: model, capUSD: cap, spentUSD: 0 } : null,
  limits: 'Single README; first-party annotations; evidence-anchor coverage is not answer correctness or Ragas faithfulness. Local CPU stage timings exclude network/storage.' + (dense ? ' Dense embeddings are local bge-small-en-v1.5 (q8, CPU); no API cost.' : ' No dense embeddings in this run.'), results: [] };
if (existsSync(out + '/results.json')) {
  if (!process.argv.includes('--resume')) throw Error('Output already contains a run; use --resume or a new EVAL_OUTPUT');
  const previous = JSON.parse(readFileSync(out + '/results.json', 'utf8'));
  if (previous.datasetHash !== report.datasetHash || previous.distractors !== distractors ||
      JSON.stringify(previous.codeHashes) !== JSON.stringify(codeHashes) ||
      previous.generation?.requestedModel !== report.generation?.requestedModel) throw Error('Resume configuration differs from saved run');
  if (generate && cap < previous.generation.spentUSD) throw Error('Cap is below already spent/reserved cost');
  Object.assign(report, previous);
  if (generate) report.generation.capUSD = cap;
  report.resumedAt = new Date().toISOString(); delete report.stopped;
}
const save = () => writeFileSync(out + '/results.json', JSON.stringify(report, null, 2) + '\n');
const buildStart = performance.now();
const rows: SearchRow[] = [];
for (const doc of [...docs, ...(distractors ? SEED_DOCUMENTS : [])]) {
  for (const c of chunkDocument(doc.body, { filepath: (doc as any).filepath ?? doc.slug + '.md' })) {
    rows.push({ title: doc.title, slug: doc.slug, indexedAt: null, corpusId: 'repo-support', chunk: {
      id: `${doc.slug}:${c.ordinal}`, document_id: doc.slug, ordinal: c.ordinal, text: c.text,
      token_count: c.tokenCount, heading: c.heading, embedding: null, embedding_model: null,
      content_hash: hash(c.text), created_at: '', filepath: c.filepath, language: c.language,
      symbol: c.symbol, chunk_kind: c.chunkKind, corpus_id: 'repo-support',
    } });
  }
}
report.chunking = { wallMs: performance.now() - buildStart, chunks: rows.length,
  sourceDocuments: docs.length, targetChunks: rows.filter(r => r.slug === 'p-queue').length, distractorDocuments: distractors ? SEED_DOCUMENTS.length : 0 };
writeFileSync(out + '/chunks.json', JSON.stringify(rows, null, 2));
const byId = new Map(rows.map(r => [r.chunk.id, r]));
const corpusIdf = buildIdf(rows.map(r => `${r.title}\n${r.chunk.text}`));
const bm25 = new BM25Index(rows.map(r => ({ id: r.chunk.id, text: `${r.title}\n${r.chunk.text}` })));
if (dense) {
  const embedStart = performance.now();
  // EVAL_EMBED_CACHE enables two-phase runs on memory-tight sandboxes: phase A
  // (EVAL_EMBED_ONLY=1) loads the model, embeds in small batches, writes the
  // cache and exits; phase B reuses the vectors without the ONNX runtime
  // resident. The cache is keyed by model plus exact corpus texts.
  const embedTexts = rows.map(r => `${r.title}\n${r.chunk.text}`);
  const cacheKey = hash(LOCAL_EMBED_MODEL + '\n' + embedTexts.join('\n'));
  const cachePath = process.env.EVAL_EMBED_CACHE;
  let vectors: Float32Array[] = [];
  let cacheUsed = false;
  if (cachePath && existsSync(cachePath)) {
    const cached = JSON.parse(readFileSync(cachePath, 'utf8'));
    if (cached.key !== cacheKey) throw Error('Embedding cache does not match this corpus and model');
    vectors = cached.vectors.map((v: number[]) => Float32Array.from(v));
    cacheUsed = true;
  } else {
    for (let i = 0; i < embedTexts.length; i += 16) {
      vectors.push(...await localEmbed(embedTexts.slice(i, i + 16), 'document'));
      (globalThis as any).gc?.();
    }
    if (cachePath) writeFileSync(cachePath, JSON.stringify({ key: cacheKey, model: LOCAL_EMBED_MODEL, vectors: vectors.map(v => Array.from(v)) }));
  }
  if (process.env.EVAL_EMBED_ONLY) { console.log(`Embedded ${vectors.length} chunks${cacheUsed ? ' (cache)' : ''}; exiting`); process.exit(0); }
  if (!vectors.length) throw Error('Local embedding pipeline unavailable; install @huggingface/transformers or drop --dense');
  rows.forEach((r, i) => { r.chunk.embedding = JSON.stringify(Array.from(vectors[i])); r.chunk.embedding_model = LOCAL_EMBED_MODEL; });
  report.dense = { model: LOCAL_EMBED_MODEL, status: localEmbedStatus(), dims: vectors[0].length, chunksEmbedded: rows.length, cacheUsed,
    embedWallMs: Math.round(performance.now() - embedStart), peakRssMB: Math.round(process.memoryUsage().rss / 1048576) };
}
const pack = (ids: string[]) => {
  let tokens = 0;
  return ids.filter(id => { const n = byId.get(id)!.chunk.token_count; if (tokens + n > 1400) return false; tokens += n; return true; });
};
type Evidence = { quote: string; start: number; end: number; line: number };
// Scored on the text actually packed: a chunk trimmed to a passage only
// covers the quotes that survived the trim. `texts` defaults to whole chunks.
function metrics(ids: string[], gold: Evidence[], texts?: Map<string, string>) {
  if (!gold.length) return { evidenceRecall: null, completeEvidence: null, reciprocalRank: null, evidencePrecision: null };
  const covers = (id: string, e: Evidence) => normalize(texts?.get(id) ?? byId.get(id)!.chunk.text).includes(normalize(e.quote));
  const found = gold.filter(e => ids.some(id => covers(id, e))).length;
  const first = ids.findIndex(id => gold.some(e => covers(id, e)));
  return { evidenceRecall: found / gold.length, completeEvidence: Number(found === gold.length),
    reciprocalRank: first < 0 ? 0 : 1 / (first + 1), evidencePrecision: ids.length ? ids.filter(id => gold.some(e => covers(id, e))).length / ids.length : 0 };
}
let catalog: any;
if (generate) {
  const r = await fetch('https://openrouter.ai/api/v1/models');
  if (!r.ok) throw Error('Cannot verify live model catalog');
  catalog = (await r.json()).data.find((m: any) => m.id === model);
  if (!catalog) throw Error('Requested model is absent from OpenRouter catalog');
  report.generation.catalog = catalog;
}
async function complete(system: string, user: string) {
  // Conservative character upper bound for inputs; output includes reasoning tokens.
  const reserve = (system.length + user.length + 1024) * Number(catalog.pricing.prompt) + 4096 * Number(catalog.pricing.completion);
  if (!Number.isFinite(reserve) || reserve <= 0) throw Error('Cannot establish a conservative request cost');
  if (report.generation.spentUSD + reserve > cap) throw Error('Evaluation spending cap reached before request');
  // Write-ahead reservation also covers a process crash or transport timeout.
  report.generation.spentUSD += reserve; save();
  const t = performance.now();
  const r = await fetch('https://openrouter.ai/api/v1/chat/completions', { method: 'POST',
    headers: { Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, provider: { allow_fallbacks: false }, messages: [{ role: 'system', content: system }, { role: 'user', content: user }], temperature: 0, seed: 42, max_tokens: 4096, reasoning: { effort: 'low' } }),
    signal: AbortSignal.timeout(180000) });
  // Reserve uncertain charges on failures. Never log request headers or raw provider errors.
  if (!r.ok) throw Error(`Provider HTTP ${r.status}`);
  const data = await r.json();
  const cost = data.usage?.cost;
  if (typeof cost === 'number') report.generation.spentUSD += cost - reserve;
  const choice = data.choices?.[0];
  if (!choice?.message?.content || choice.finish_reason !== 'stop') throw Error('Missing or truncated model answer');
  return { answer: choice.message.content, model: data.model, provider: data.provider, id: data.id, usage: data.usage,
    costBasis: typeof cost === 'number' ? 'provider reported' : 'conservative reserve', wallMs: performance.now() - t };
}
for (const [index, item] of dataset.cases.entries()) {
  const t = performance.now();
  const baselineIds = pack(bm25.search(item.question, 8).map(r => r.id));
  const baselineMs = performance.now() - t;
  const result = retrieveFromRows({ query: item.question, queryVector: null, mode: 'keyword', topK: 8, embeddingModel: null, rows,
    corpusScope: { kind: 'corpus', corpusId: 'repo-support' }, storage: { backend: 'ephemeral', durable: false, denseAvailable: false, warning: null } });
  // Arm: the opt-in coverage packer on the same reranked candidates.
  const covResult = retrieveFromRows({ query: item.question, queryVector: null, mode: 'keyword', topK: 8, embeddingModel: null, rows,
    corpusScope: { kind: 'corpus', corpusId: 'repo-support' }, storage: { backend: 'ephemeral', durable: false, denseAvailable: false, warning: null }, packing: 'coverage' });
  const covIds = covResult.chunks.map(c => c.chunkId);
  const covText = new Map(covResult.chunks.map(c => [c.chunkId, c.text] as [string, string]));
  // Ablation 2: plain BM25 top-8 candidates, coverage packer, no reranker and no
  // support gate (every candidate is primary). Isolates the packing algorithm.
  const bm25Pool = bm25.search(item.question, 8).map((r, i) => { const row = byId.get(r.id)!; return { chunkId: r.id, documentId: row.slug, slug: row.slug, title: row.title,
    text: row.chunk.text, heading: null, score: 1 / (i + 1), rank: i + 1, retriever: 'keyword', tokenCount: row.chunk.token_count } as any; });
  const bm25Cov = packByCoverage({ pool: bm25Pool, primary: new Set(bm25Pool.map((c: any) => c.chunkId)), terms: coverageTerms(item.question), idf: corpusIdf, budget: 1400 });
  const bm25CovIds = bm25Cov.packed.map(c => c.chunkId);
  const bm25CovText = new Map(bm25Cov.packed.map(c => [c.chunkId, c.text] as [string, string]));
  // Arm: StitchRAG-style anchor sentence packing on the same reranked candidates.
  const anchResult = retrieveFromRows({ query: item.question, queryVector: null, mode: 'keyword', topK: 8, embeddingModel: null, rows,
    corpusScope: { kind: 'corpus', corpusId: 'repo-support' }, storage: { backend: 'ephemeral', durable: false, denseAvailable: false, warning: null }, packing: 'anchor' });
  const anchIds = anchResult.chunks.map(c => c.chunkId);
  const anchText = new Map(anchResult.chunks.map(c => [c.chunkId, c.text] as [string, string]));
  // Ablation: plain BM25 top-8 candidates, anchor packer, no reranker and no gate.
  const bm25Anch = packByAnchors({ pool: bm25Pool, primary: new Set(bm25Pool.map((c: any) => c.chunkId)), terms: coverageTerms(item.question), idf: corpusIdf, budget: 1400, query: item.question });
  const bm25AnchIds = bm25Anch.packed.map(c => c.chunkId);
  const bm25AnchText = new Map(bm25Anch.packed.map(c => [c.chunkId, c.text] as [string, string]));
  let denseRow: any = null, hybridRow: any = null;
  if (dense) {
    const [qv] = await localEmbed([item.question], 'query');
    const storageDense = { backend: 'ephemeral' as const, durable: false, denseAvailable: true, warning: null };
    const d = retrieveFromRows({ query: item.question, queryVector: qv, mode: 'dense', topK: 8, embeddingModel: LOCAL_EMBED_MODEL, rows,
      corpusScope: { kind: 'corpus', corpusId: 'repo-support' }, storage: storageDense });
    const dIds = d.chunks.map(c => c.chunkId);
    const stageTop = (r: typeof d) => ({ dense: r.stages.dense.slice(0, 5), keyword: r.stages.keyword.slice(0, 5), rerank: r.stages.rerank.slice(0, 5) });
    denseRow = { ids: dIds, metrics: metrics(dIds, item.evidence, new Map(d.chunks.map(c => [c.chunkId, c.text] as [string, string]))), gate: d.evidence, tokens: d.contextTokens, denseMs: d.denseMs, denseDiag: d.dense, stageTop: stageTop(d) };
    const h = retrieveFromRows({ query: item.question, queryVector: qv, mode: 'hybrid', topK: 8, embeddingModel: LOCAL_EMBED_MODEL, rows,
      corpusScope: { kind: 'corpus', corpusId: 'repo-support' }, storage: storageDense });
    const hIds = h.chunks.map(c => c.chunkId);
    hybridRow = { ids: hIds, metrics: metrics(hIds, item.evidence, new Map(h.chunks.map(c => [c.chunkId, c.text] as [string, string]))), gate: h.evidence, tokens: h.contextTokens, denseMs: h.denseMs, keywordMs: h.keywordMs, rerankMs: h.rerankMs, denseDiag: h.dense, stageTop: stageTop(h) };
  }
  const ids = result.chunks.map(c => c.chunkId);
  const packedText = new Map(result.chunks.map(c => [c.chunkId, c.text] as [string, string]));
  const oracle = rows.filter(r => item.evidence.some((e: Evidence) => normalize(r.chunk.text).includes(normalize(e.quote)))).map(r => r.chunk.id);
  const existing = report.results.find((r: any) => r.id === item.id);
  const row: any = existing ?? { id: item.id, split: item.split, category: item.category, answerable: item.answerable,
    question: item.question, requiredClaims: item.requiredClaims, evidence: item.evidence,
    bm25: { ids: baselineIds, metrics: metrics(baselineIds, item.evidence), wallMs: baselineMs },
    intellirag: { ids, metrics: metrics(ids, item.evidence, packedText), trimmed: result.chunks.filter(c => c.text !== byId.get(c.chunkId)!.chunk.text).map(c => c.chunkId), gate: result.evidenceGate, tokens: result.contextTokens,
      stages: { keywordMs: result.keywordMs, rerankMs: result.rerankMs, assembleMs: result.assembleMs }, candidates: result.candidates },
    oracle: { ids: oracle, metrics: metrics(oracle, item.evidence) },
    intelliragCoveragePacking: { ids: covIds, metrics: metrics(covIds, item.evidence, covText), gate: covResult.evidence, tokens: covResult.contextTokens, coverage: covResult.coverage },
    bm25CoveragePacking: { ids: bm25CovIds, metrics: metrics(bm25CovIds, item.evidence, bm25CovText), tokens: bm25Cov.report.usedTokens, coverage: bm25Cov.report.ratio },
    intelliragAnchorPacking: { ids: anchIds, metrics: metrics(anchIds, item.evidence, anchText), gate: anchResult.evidence, tokens: anchResult.contextTokens },
    bm25AnchorPacking: { ids: bm25AnchIds, metrics: metrics(bm25AnchIds, item.evidence, bm25AnchText), tokens: bm25Anch.report.usedTokens },
    ...(denseRow ? { intelliragDense: denseRow, intelliragHybrid: hybridRow } : {}),
    coverage: result.coverage };
  if (!existing) report.results.push(row); save();
  if (generate) {
    row.answers ??= {};
    const arms = ['no-context', 'bm25', 'intellirag', 'oracle', 'full-context'];
    // Rotate order to reduce always-first provider/cache effects.
    for (const arm of [...arms.slice(index % arms.length), ...arms.slice(0, index % arms.length)]) {
      const file = `${out}/${item.id}-${arm}.json`;
      try {
        if (existsSync(file)) { row.answers[arm] = JSON.parse(readFileSync(file, 'utf8')); continue; }
        const selected = arm === 'bm25' ? baselineIds : arm === 'intellirag' ? ids : oracle;
        // The exact text the generator sees, per selected chunk (trimmed
        // passage for intellirag, full chunk otherwise). Stored contexts for
        // judging must be these same texts, never the untrimmed originals.
        const { context, seenTexts } = buildGeneratorContext({ arm, selectedIds: selected,
          packedText, chunkById: (id: string) => ({ title: byId.get(id)!.title, text: byId.get(id)!.chunk.text }), source });
        const response = arm === 'intellirag' && result.evidence === 'insufficient'
          ? { answer: 'Not in the indexed corpus.', model: 'grounding-gate', wallMs: 0 }
          : await complete(arm === 'no-context' ? 'Answer the repository support question using your knowledge. If unknown, say so. Do not fabricate evidence.' : GROUNDED_SYSTEM,
            arm === 'no-context' ? item.question : `Sources:\n${context}\n\nQuestion: ${item.question}\n\nAnswer with a complete, readable response:`);
        row.answers[arm] = response;
        row.answers[arm].contexts = seenTexts;
        writeFileSync(file, JSON.stringify(response, null, 2));
      } catch (error) {
        row.answers[arm] = { error: error instanceof Error ? error.message : 'Generation failed' };
        report.stopped = true; save(); throw error;
      }
      save();
    }
  }
  console.log(`${item.id}: bm25 ${row.bm25.metrics.evidenceRecall ?? 'n/a'} | bm25+coverage ${row.bm25CoveragePacking?.metrics.evidenceRecall ?? 'n/a'} | intellirag ${row.intellirag.metrics.evidenceRecall ?? 'n/a'} | intellirag+coverage ${row.intelliragCoveragePacking?.metrics.evidenceRecall ?? 'n/a'} | bm25+anch ${row.bm25AnchorPacking?.metrics.evidenceRecall ?? 'n/a'} | ir+anch ${row.intelliragAnchorPacking?.metrics.evidenceRecall ?? 'n/a'}${denseRow ? ` | dense ${denseRow.metrics.evidenceRecall ?? 'n/a'} | hybrid ${hybridRow.metrics.evidenceRecall ?? 'n/a'}` : ''}; gate ${result.evidence}; missing terms: ${result.coverage?.missing.join(', ') || '-'}`);
}
report.complete = true; save();
if (generate) {
  const records = report.results.flatMap((r: any) => Object.entries(r.answers).filter(([, a]: any) => !a.error).map(([arm, a]: any) => ({
    id: r.id, arm, user_input: r.question, response: a.answer, retrieved_contexts: a.contexts,
    reference: r.answerable ? r.requiredClaims.join('. ') : 'The provided source does not establish the requested information.',
  })));
  writeFileSync(out + '/ragas-input.jsonl', records.map((r: any) => JSON.stringify(r)).join('\n') + '\n');
}
console.log(`Saved measured results to ${out}`);
