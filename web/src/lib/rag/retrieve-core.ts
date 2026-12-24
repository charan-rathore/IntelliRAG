import { cosineSimilarity, parseEmbedding } from "./text";
import {
  SCORE_SEMANTICS,
  idfOf,
  corpusVocab,
  expandQueryCues,
  payloadQuery,
  queryTerms,
  rerankCalibrated,
  retrievalQuery,
  rrfFuse,
  selectContext,
  selectContextCoverage,
  type IdF,
} from "./ranking";
import { absentActions } from "./asked-action";
import { foreignNames } from "./foreign-name";
import { absentSubject, coverageReportOf, coverageTerms, surfaceTerm, type CoverageReport } from "./coverage-pack";
import { STRONG_DENSE_SUPPORT, classifyEvidence } from "./evidence";
import { BM25Index } from "./bm25";

/**
 * What a set of passages is worth knowing before any question: its index, how
 * rare each word is, and which words it has. All three come from splitting the
 * text into words once. That split is most of the cost of a question, so it is
 * kept, by content: every request loads its own array of rows, and the same
 * passages in a new array are still the same passages.
 */
type CorpusWords = { index: BM25Index; idf: IdF; vocab: ReadonlySet<string>; chars: number };
const WORDS = new Map<string, CorpusWords>();
/** Characters of source text kept indexed, the least recently used dropped first. */
export const WORDS_CACHE_CHARS = 32_000_000;
const indexStats = { builds: 0, hits: 0, evictions: 0 };
export function retrieveIndexStats() {
  return { ...indexStats, entries: WORDS.size, chars: [...WORDS.values()].reduce((n, w) => n + w.chars, 0) };
}
export function resetIndexCacheForTests() {
  WORDS.clear();
  indexStats.builds = indexStats.hits = indexStats.evictions = 0;
}
/** Ids, titles and content hashes of the passages, in order, as 64 bits plus how many there are. */
function fingerprint(rows: SearchRow[]): string {
  let h = 0x811c9dc5, g = 0x9e3779b9;
  const mix = (s: string) => {
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h = Math.imul(h ^ c, 0x01000193); g = Math.imul(g ^ c, 0x85ebca6b); g ^= g >>> 13; }
    h = Math.imul(h ^ 0xffff, 0x01000193); g = Math.imul(g ^ 0xffff, 0x85ebca6b);
  };
  for (const r of rows) { mix(r.chunk.id); mix(r.title); mix(r.chunk.content_hash || r.chunk.text); mix(String(r.chunk.text.length)); }
  return `${rows.length}:${(h >>> 0).toString(36)}:${(g >>> 0).toString(36)}`;
}
function wordsOf(rows: SearchRow[]): CorpusWords {
  const key = fingerprint(rows), hit = WORDS.get(key);
  if (hit) {
    indexStats.hits++;
    WORDS.delete(key); WORDS.set(key, hit);
    return hit;
  }
  indexStats.builds++;
  const index = new BM25Index(rows.map((r) => ({ id: r.chunk.id, text: `${r.title}\n${r.chunk.text}` })));
  const idf = idfOf(index.frequencies(), index.size);
  const made: CorpusWords = { index, idf, vocab: new Set(idf.keys()), chars: rows.reduce((n, r) => n + r.title.length + r.chunk.text.length, 0) };
  // Too big to keep without breaking the limit: use it, don't store it.
  if (made.chars > WORDS_CACHE_CHARS) return made;
  WORDS.set(key, made);
  let kept = [...WORDS.values()].reduce((n, w) => n + w.chars, 0);
  for (const [old, w] of WORDS) { if (kept <= WORDS_CACHE_CHARS) break; WORDS.delete(old); kept -= w.chars; indexStats.evictions++; }
  return made;
}
// Parsed dense vectors. Parsing the text embeddings dominated the scan - about
// eighty times the cosine it feeds on a 50k-chunk corpus - so the parse is
// cached the way the BM25 index is. Two differences from that cache matter:
// it is keyed by scope rather than by the rows array, because every request
// loads a fresh array and an identity key would never hit across requests; and
// its fingerprint includes the embedding text itself, because a re-embedding
// keeps a chunk's id and content hash and changes only that column, so a
// text-only fingerprint would serve a stale vector.
const DENSE_CACHE = new Map<string, { fp: number; vectors: Map<string, number[]>; usedAt: number }>();
/** Vectors kept across scopes. 768 dims is ~6 KB each, so this is ~120 MB. */
export const DENSE_CACHE_LIMIT = 20_000;
const denseStats = { parses: 0, hits: 0, evictions: 0, skipped: 0 };
export function retrieveDenseCacheStats() {
  return {
    ...denseStats,
    entries: DENSE_CACHE.size,
    vectors: [...DENSE_CACHE.values()].reduce((n, e) => n + e.vectors.size, 0),
  };
}
export function resetDenseCacheForTests() {
  DENSE_CACHE.clear();
  denseStats.parses = 0;
  denseStats.hits = 0;
  denseStats.evictions = 0;
  denseStats.skipped = 0;
}
function fnv1a(text: string, seed = 0x811c9dc5): number {
  let h = seed;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}
/** Fingerprint of the chunk set actually scored, embedding text included. */
function denseFingerprint(rows: SearchRow[]): number {
  let h = 0x811c9dc5;
  for (const r of rows) {
    h = fnv1a(`${r.chunk.id}|${r.chunk.embedding_model ?? ""}|`, h);
    h = fnv1a(r.chunk.embedding ?? "", h);
  }
  return h >>> 0;
}
/** The parsed vectors for a scored row set, reused when its fingerprint matches. */
function denseVectorsFor(scopeKey: string, rows: SearchRow[], fp: number): Map<string, number[]> {
  const hit = DENSE_CACHE.get(scopeKey);
  if (hit && hit.fp === fp) {
    hit.usedAt = Date.now();
    denseStats.hits += 1;
    return hit.vectors;
  }
  const vectors = new Map<string, number[]>();
  for (const row of rows) {
    const vec = parseEmbedding(row.chunk.embedding);
    denseStats.parses += 1;
    if (vec) vectors.set(row.chunk.id, vec);
  }
  // A scope bigger than the budget cannot be trimmed without dropping vectors the
  // current request needs, so it is scored but never stored. Bounded means bounded.
  if (vectors.size > DENSE_CACHE_LIMIT) {
    denseStats.skipped += 1;
    return vectors;
  }
  DENSE_CACHE.set(scopeKey, { fp, vectors, usedAt: Date.now() });
  trimDenseCache(scopeKey);
  return vectors;
}

/** Evict least-recently-used scopes until the vector budget fits. */
function trimDenseCache(keep: string) {
  let total = [...DENSE_CACHE.values()].reduce((n, e) => n + e.vectors.size, 0);
  if (total <= DENSE_CACHE_LIMIT) return;
  const order = [...DENSE_CACHE.entries()]
    .filter(([key]) => key !== keep)
    .sort((a, b) => a[1].usedAt - b[1].usedAt);
  for (const [key, entry] of order) {
    if (total <= DENSE_CACHE_LIMIT) break;
    DENSE_CACHE.delete(key);
    total -= entry.vectors.size;
    denseStats.evictions += 1;
  }
}
import { overlapTerms } from "./trace";
import { DefinitionIndex, devEntities } from "./dev-entities";

/** Definitions index per searchable row set, like the BM25 cache. */
const DEF_CACHE = new WeakMap<SearchRow[], Map<string, { fp: ReturnType<typeof fingerprint>; defs: DefinitionIndex }>>();
function defsFor(all: SearchRow[], scoped: SearchRow[], scopeKey: string): DefinitionIndex {
  let byScope = DEF_CACHE.get(all);
  if (!byScope) DEF_CACHE.set(all, (byScope = new Map()));
  const fp = fingerprint(scoped);
  const hit = byScope.get(scopeKey);
  if (hit && hit.fp === fp) return hit.defs;
  const defs = new DefinitionIndex(scoped.filter((r) => r.chunk.chunk_kind === "code").map((r) => ({ path: r.slug, text: r.chunk.text })));
  byScope.set(scopeKey, { fp, defs });
  return defs;
}
import { fingerprint as passageFingerprint, recallExperience, type ExperienceLog, type ExperiencePolicy } from "./experience";
import type {
  ChunkKind,
  ChunkRow,
  DenseDiagnostics,
  EvidenceGate,
  EvidenceKind,
  RetrievalCandidate,
  RetrievalMode,
  RetrievedChunk,
  RetrievalTrace,
  StageRank,
  StorageStatus,
} from "./types";
import type { CorpusScope } from "./corpus-scope";
import { SEED_CORPUS_ID } from "./corpus-scope";
import { CONTEXT_TOKEN_BUDGET, EMBEDDING_MODEL, RRF_K } from "./types";

export type SearchRow = {
  chunk: ChunkRow;
  title: string;
  slug: string;
  indexedAt: string | null;
  corpusId: string;
};

function toRetrieved(
  chunkId: string,
  meta: Map<string, SearchRow>,
  score: number,
  rank: number,
  retriever: RetrievedChunk["retriever"],
): RetrievedChunk | null {
  const row = meta.get(chunkId);
  if (!row) return null;
  return {
    chunkId,
    documentId: row.chunk.document_id,
    slug: row.slug,
    title: row.title,
    text: row.chunk.text,
    heading: row.chunk.heading,
    score,
    rank,
    retriever,
    tokenCount: row.chunk.token_count,
    indexedAt: row.indexedAt,
    embeddingModel: row.chunk.embedding_model,
    filepath: row.chunk.filepath,
    language: row.chunk.language,
    symbol: row.chunk.symbol,
    chunkKind: (row.chunk.chunk_kind ?? "prose") as ChunkKind,
    corpusId: row.corpusId || row.chunk.corpus_id || SEED_CORPUS_ID,
    sourceFingerprint: passageFingerprint(row.chunk.text),
  };
}

export type RetrieveResult = {
  chunks: RetrievedChunk[];
  candidates: RetrievalCandidate[];
  stages: {
    dense: StageRank[];
    keyword: StageRank[];
    fused: StageRank[];
    rerank: StageRank[];
  };
  trace: RetrievalTrace;
  denseMs: number;
  keywordMs: number;
  rerankMs: number;
  assembleMs: number;
  candidateCount: number;
  contextTokens: number;
  evidence: EvidenceKind;
  evidenceNote: string;
  /** Words the question is about that the source never uses. The refusal names them. */
  absentTerms: string[];
  evidenceGate: EvidenceGate;
  probe?: string;
  dense: DenseDiagnostics;
  actualMode: RetrievalMode;
  corpusId: string | null;
  corpusScope: "corpus" | "all";
  /** Coverage packer report (null under rank packing or an underspecified query). */
  coverage: CoverageReport | null;
};

/**
 * How the context budget is spent once evidence is supported.
 * - "rank": up to three whole chunks in rerank order (default).
 * - "coverage": verbatim paragraph spans chosen for query-term coverage per
 *   token (coverage-pack.ts). Opt-in: on the frozen p-queue diagnostic it
 *   recovers evidence rank packing misses (76.7% vs 73.3%), but loses under
 *   the distractor stress test (73.3% vs 83.3%). See eval/repo-support.
 * Either way the trace carries a coverage report of what was packed.
 */
export type ContextPacking = "coverage" | "rank";
export const DEFAULT_CONTEXT_PACKING: ContextPacking = "rank";

function firstSlugRanks(chunks: RetrievedChunk[]): StageRank[] {
  const seen = new Set<string>();
  const out: StageRank[] = [];
  for (const c of chunks) {
    if (seen.has(c.slug)) continue;
    seen.add(c.slug);
    out.push({
      slug: c.slug,
      title: c.title,
      score: c.score,
      rank: out.length + 1,
      corpusId: c.corpusId,
    });
  }
  return out;
}

function rankMap(chunks: RetrievedChunk[]) {
  const map = new Map<string, number>();
  for (const c of chunks) {
    if (!map.has(c.chunkId)) map.set(c.chunkId, c.rank);
  }
  return map;
}

export function retrieveFromRows(opts: {
  query: string;
  queryVector: number[] | null;
  mode: RetrievalMode;
  topK: number;
  embeddingModel: string | null;
  rows: SearchRow[];
  storage: StorageStatus;
  preferredSlugs?: string[];
  graphPathCosts?: Map<string, number>;
  corpusScope?: CorpusScope;
  packing?: ContextPacking;
  /** What this corpus has learned from rated answers (experience.ts). */
  experience?: ExperienceLog | null;
  experiencePolicy?: Partial<ExperiencePolicy>;
  /** Packing knobs the self-improvement loop may edit (defaults: types.ts). */
  packingPolicy?: { relativeFloor?: number; soloMargin?: number; maxPassages?: number };
  /** Link code the question names to the files defining it (default on; evals turn it off for a baseline). */
  linkCode?: boolean;
}): RetrieveResult {
  const scope = opts.corpusScope ?? { kind: "corpus", corpusId: SEED_CORPUS_ID };
  const scopedRows =
    scope.kind === "all"
      ? opts.rows
      : opts.rows.filter((r) => (r.corpusId || r.chunk.corpus_id || SEED_CORPUS_ID) === scope.corpusId);
  const meta = new Map<string, SearchRow>();
  for (const row of scopedRows) meta.set(row.chunk.id, row);

  const query = payloadQuery(opts.query);
  const experienceCorpus = scope.kind === "corpus" ? scope.corpusId : null;
  const recall = experienceCorpus && opts.experience
    ? recallExperience(opts.experience, experienceCorpus, scopedRows.map((r) => ({ chunkId: r.chunk.id, text: r.chunk.text })), query, opts.experiencePolicy)
    : null;
  const words = wordsOf(scopedRows);
  // What the source itself says, for the refusal that a name is never mentioned:
  // learned wordings must not make an absent subject look present.
  const sourceVocab = words.vocab;
  // Learned wordings are part of how a passage is matched, so their words count
  // as the corpus's words (a question in them isn't filtered out as unknown).
  // They don't change any word's idf: a word only learned wordings use is
  // weighted like the rarest word in the source, and the source's own words
  // keep the weights the source gives them.
  let vocab: ReadonlySet<string> = sourceVocab, idf = words.idf;
  if (recall?.expansions.size) {
    const learnedText = [...recall.expansions.values()];
    vocab = new Set([...sourceVocab, ...corpusVocab(learnedText)]);
    const rarest = Math.max(0, ...idf.values());
    const learnedIdf = new Map(idf);
    for (const t of vocab) if (!learnedIdf.has(t)) learnedIdf.set(t, rarest);
    idf = learnedIdf;
  }
  // Demo-tuned cue expansion is scoped to the seed corpus only; corpora the
  // user ingests (GitHub repos, uploads) must compete on their own text.
  const cues = scope.kind === "corpus" && scope.corpusId === SEED_CORPUS_ID ? expandQueryCues(query) : [];
  const terms = [...new Set([...queryTerms(query, vocab), ...cues])];
  const bm25Query = `${retrievalQuery(query, vocab)} ${cues.join(" ")}`.trim();

  const retrieveN = Math.min(80, Math.max(scopedRows.length, opts.topK * 4, 10));
  let dense: RetrievedChunk[] = [];
  let keyword: RetrievedChunk[] = [];
  const denseScores = new Map<string, number>();
  const keywordScores = new Map<string, number>();

  const expectedModel = opts.embeddingModel ?? EMBEDDING_MODEL;
  let compatible = 0;
  let modelMatch = true;

  const queryEmbeddingProduced = Boolean(opts.queryVector?.length);
  const denseWanted = opts.mode !== "keyword";
  let skippedReason: string | null = null;

  if (!opts.storage.denseAvailable && denseWanted) {
    skippedReason = "Durable embeddings are unavailable (ephemeral Vercel storage). Fell back to BM25.";
  } else if (denseWanted && !queryEmbeddingProduced) {
    skippedReason = "Query embedding was not produced. Fell back to BM25.";
  }

  const denseStart = performance.now();
  if (denseWanted && queryEmbeddingProduced && opts.storage.denseAvailable && opts.queryVector) {
    const scored: Array<{ id: string; score: number }> = [];
    const denseScopeKey = opts.corpusScope
      ? opts.corpusScope.kind === "all"
        ? "all"
        : `corpus:${opts.corpusScope.corpusId}`
      : "all";
    const denseVectors = denseVectorsFor(denseScopeKey, scopedRows, denseFingerprint(scopedRows));
    for (const row of scopedRows) {
      const model = row.chunk.embedding_model;
      if (model && model !== expectedModel) {
        modelMatch = false;
        continue;
      }
      const vec = denseVectors.get(row.chunk.id);
      if (!vec || vec.length !== opts.queryVector.length) continue;
      compatible += 1;
      scored.push({ id: row.chunk.id, score: cosineSimilarity(opts.queryVector, vec) });
    }
    if (!compatible) {
      skippedReason =
        "No stored vectors matched the query embedding model/dimension. Query embedding alone is not dense retrieval. Fell back to BM25.";
    } else {
      scored.sort((a, b) => b.score - a.score);
      for (const s of scored) denseScores.set(s.id, s.score);
      dense = scored
        .slice(0, retrieveN)
        .map((s, i) => toRetrieved(s.id, meta, s.score, i + 1, "dense"))
        .filter((c): c is RetrievedChunk => Boolean(c));
    }
  }
  const denseMs = performance.now() - denseStart;

  const kwStart = performance.now();
  if (opts.mode !== "dense" || !dense.length) {
    const lexicalQuery = terms.join(" ") || bm25Query;
    const hits = words.index.search(lexicalQuery, retrieveN);
    for (const s of hits) keywordScores.set(s.id, s.score);
    keyword = hits
      .map((s, i) => toRetrieved(s.id, meta, s.score, i + 1, "keyword"))
      .filter((c): c is RetrievedChunk => Boolean(c));
    if (scopedRows.length <= 80) {
      for (const row of scopedRows) {
        if (keywordScores.has(row.chunk.id)) continue;
        keywordScores.set(row.chunk.id, 0);
        const extra = toRetrieved(row.chunk.id, meta, 0, keyword.length + 1, "keyword");
        if (extra) keyword.push(extra);
      }
    }
  }
  // Experience: wordings people confirmed for a passage match it too. Their
  // ranking is fused with BM25's by reciprocal rank, so a learned match can
  // lift a passage the question's own words missed, without replacing BM25.
  if (recall?.expansions.size && (opts.experiencePolicy?.fuse ?? true)) {
    const learned = new BM25Index([...recall.expansions].map(([id, text]) => ({ id, text })));
    const hits = learned.search(terms.join(" ") || bm25Query, retrieveN);
    if (hits.length) {
      const rrf = new Map<string, number>();
      keyword.forEach((c, i) => rrf.set(c.chunkId, 1 / (RRF_K + i + 1)));
      hits.forEach((h, i) => rrf.set(h.id, (rrf.get(h.id) ?? 0) + 1 / (RRF_K + i + 1)));
      const byId = new Map(keyword.map((c) => [c.chunkId, c]));
      for (const h of hits) {
        if (byId.has(h.id)) continue;
        const extra = toRetrieved(h.id, meta, 0, 0, "keyword");
        if (extra) { byId.set(h.id, extra); if (!keywordScores.has(h.id)) keywordScores.set(h.id, 0); }
      }
      keyword = [...byId.values()]
        .sort((a, b) => (rrf.get(b.chunkId) ?? 0) - (rrf.get(a.chunkId) ?? 0))
        .map((c, i) => ({ ...c, rank: i + 1 }));
    }
  }
  // Code the question names (a traceback's file, `module.Class`, a function
  // call) links to the files that define it (dev-entities.ts). Those files'
  // passages join the candidates and get a bounded lift in the reranker.
  let codeLinks: Map<string, number> | undefined;
  if (opts.linkCode !== false && scope.kind === "corpus" && scope.corpusId !== SEED_CORPUS_ID && scopedRows.some((r) => r.chunk.chunk_kind === "code")) {
    const ents = devEntities(opts.query);
    if (ents.paths.length || ents.modules.length || ents.symbols.length) {
      const link = defsFor(opts.rows, scopedRows, scope.corpusId).link(ents);
      if (link.size) {
        codeLinks = new Map([...link].sort((a, b) => b[1] - a[1]).slice(0, 4));
        const have = new Set(keyword.map((c) => c.chunkId));
        for (const row of scopedRows) {
          if (!codeLinks.has(row.slug) || have.has(row.chunk.id)) continue;
          const extra = toRetrieved(row.chunk.id, meta, 0, keyword.length + 1, "keyword");
          if (extra) { keyword.push(extra); have.add(row.chunk.id); if (!keywordScores.has(row.chunk.id)) keywordScores.set(row.chunk.id, 0); }
        }
      }
    }
  }
  const keywordMs = performance.now() - kwStart;

  const useHybrid = Boolean(dense.length && keyword.length && opts.mode === "hybrid");
  const fusedPack = useHybrid ? rrfFuse(dense, keyword, retrieveN) : null;
  const fused =
    fusedPack?.fused ??
    (dense.length && opts.mode === "dense" ? dense : keyword.length ? keyword : dense);

  const rerankStart = performance.now();
  const { ranked, scores: rerankScores, signals } = rerankCalibrated({
    query,
    candidates: fused,
    denseScores,
    keywordScores,
    idf,
    terms,
    preferredSlugs: opts.preferredSlugs,
    graphPathCosts: opts.graphPathCosts,
    expansions: recall?.expansions,
    demote: recall?.demote,
    learnedBoost: recall?.boost,
    learned: recall?.learned,
    codeLinks,
  });
  const rerankMs = performance.now() - rerankStart;

  const assembleStart = performance.now();
  const packing = opts.packing ?? DEFAULT_CONTEXT_PACKING;
  // The refusal decision always comes from the calibrated rank-order packer,
  // so changing how the budget is spent can never change what is refused.
  const gateDecision = selectContext(ranked, signals, {
    query,
    idf,
    maxTokens: CONTEXT_TOKEN_BUDGET,
    topK: Math.min(opts.packingPolicy?.maxPassages ?? 3, opts.topK),
    relativeFloor: opts.packingPolicy?.relativeFloor,
    soloMargin: opts.packingPolicy?.soloMargin,
  });
  const coverageDecision =
    packing === "coverage" && gateDecision.packed.length
      ? selectContextCoverage(ranked, signals, {
          query,
          idf,
          maxTokens: CONTEXT_TOKEN_BUDGET,
          anchor: gateDecision.packed[0]?.chunkId ?? null,
          allowedSlugs: new Set(gateDecision.packed.map((c) => c.slug)),
        })
      : null;
  const useCoverage = Boolean(coverageDecision?.packed.length);
  const packed = useCoverage ? coverageDecision!.packed : gateDecision.packed;
  const dropReasons = useCoverage ? coverageDecision!.dropReasons : gateDecision.dropReasons;
  const rawCoverage = useCoverage
    ? coverageDecision!.coverage
    : packed.length
      ? coverageReportOf(packed, coverageTerms(query), idf, CONTEXT_TOKEN_BUDGET)
      : null;
  const coverage: CoverageReport | null = rawCoverage && {
    ...rawCoverage,
    covered: rawCoverage.covered.map((t) => surfaceTerm(query, t)),
    missing: rawCoverage.missing.map((t) => surfaceTerm(query, t)),
  };
  const assembleMs = performance.now() - assembleStart;

  const packedIds = new Set(packed.map((c) => c.chunkId));
  const denseSlugRanks = firstSlugRanks(dense);
  const classified = classifyEvidence({
    query,
    rawQuery: opts.query,
    packed: gateDecision.packed,
    ranked,
    signals,
    denseRank1Slug: denseSlugRanks[0]?.slug ?? null,
  });
  // The source never names what the question is about: refuse rather than
  // answer a neighbouring question (coverage-pack.ts, absentSubject).
  // Positive and ambiguous verdicts both go on to answer, so both are checked.
  // A negative one ("the Redis guide never mentions Redlock") already says the
  // name is missing, and cites where it looked.
  const answers = classified.kind === "positive" || classified.kind === "ambiguous";
  const absent = answers ? absentSubject(query, sourceVocab) : [];
  // Same for what the question asks it to do ("retry"), unless a strong dense
  // match says the passages mean it in other words (asked-action.ts).
  const strongDense = (classified.packedTopDense ?? 0) >= STRONG_DENSE_SUPPORT;
  const undone = answers && !absent.length && !strongDense ? absentActions(query, sourceVocab) : [];
  // And for a name it has never heard of ("Support deno", foreign-name.ts).
  const foreign = answers && !absent.length && !undone.length && !strongDense ? foreignNames(query, sourceVocab) : [];
  const unnamed = [...absent, ...undone, ...foreign];
  const evidence: typeof classified = unnamed.length
    ? { ...classified, kind: "insufficient", note: `The source never mentions ${unnamed.map((t) => `“${t}”`).join(", ")}, which the question is about.` }
    : classified;
  const gatedPacked = evidence.kind === "insufficient" ? [] : packed;
  const gatedIds = new Set(gatedPacked.map((c) => c.chunkId));
  if (evidence.kind === "insufficient") {
    for (const c of packed) {
      if (!dropReasons.has(c.chunkId)) {
        dropReasons.set(c.chunkId, evidence.note);
      }
    }
  }

  const denseRanks = rankMap(dense);
  const keywordRanks = rankMap(keyword);
  const fusedRanks = rankMap(fused);

  const candidates: RetrievalCandidate[] = ranked.slice(0, 12).map((c, i) => {
    const usedInContext = gatedIds.has(c.chunkId);
    return {
      ...c,
      rank: i + 1,
      scores: {
        dense: denseScores.has(c.chunkId) ? denseScores.get(c.chunkId)! : null,
        keyword: keywordScores.has(c.chunkId) ? keywordScores.get(c.chunkId)! : null,
        hybrid: fusedPack?.scores.has(c.chunkId) ? fusedPack.scores.get(c.chunkId)! : null,
        rerank: rerankScores.get(c.chunkId) ?? c.score,
      },
      usedInContext,
      cited: false,
      overlapTerms: overlapTerms(opts.query, c.text),
      dropReason: usedInContext ? undefined : dropReasons.get(c.chunkId),
      ranks: {
        dense: denseRanks.get(c.chunkId) ?? null,
        keyword: keywordRanks.get(c.chunkId) ?? null,
        fused: fusedRanks.get(c.chunkId) ?? null,
        rerank: i + 1,
      },
    };
  });

  const denseDiag: DenseDiagnostics = {
    queryEmbeddingProduced,
    compatibleStoredVectors: compatible,
    denseCandidatesProduced: dense.length,
    embeddingModelMatch: modelMatch,
    embeddingModelExpected: expectedModel,
    skippedReason,
  };

  const resolvedMode: RetrievalMode =
    opts.mode === "hybrid" && dense.length ? "hybrid"
    : dense.length && opts.mode === "dense" ? "dense"
    : "keyword";

  const corpusId = scope.kind === "all" ? null : scope.corpusId;
  const evidenceGate: EvidenceGate = {
    ...evidence,
    clearedForInsufficient: evidence.kind === "insufficient" && packed.length > 0,
  };

  return {
    chunks: gatedPacked,
    candidates,
    trace: {
      query: opts.query,
      mode: resolvedMode,
      candidateCount: fused.length,
      usedCount: gatedPacked.length,
      candidates,
      dense: denseDiag,
      evidence: evidence.kind,
      evidenceGate,
      storage: opts.storage,
      scoreSemantics: SCORE_SEMANTICS,
      corpusId,
      corpusScope: scope.kind,
      coverage: evidence.kind === "insufficient" ? null : coverage,
    },
    denseMs,
    keywordMs,
    rerankMs,
    assembleMs,
    candidateCount: fused.length,
    contextTokens: gatedPacked.reduce((n, c) => n + c.tokenCount, 0),
    evidence: evidence.kind,
    evidenceNote: evidence.note,
    absentTerms: unnamed,
    evidenceGate,
    probe: evidence.probe,
    dense: denseDiag,
    actualMode: resolvedMode,
    corpusId,
    corpusScope: scope.kind,
    coverage: evidence.kind === "insufficient" ? null : coverage,
    stages: {
      dense: denseSlugRanks,
      keyword: firstSlugRanks(keyword),
      fused: firstSlugRanks(fused),
      rerank: firstSlugRanks(ranked),
    },
  };
}
