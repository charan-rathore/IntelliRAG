import { GenerationError, recordedModel, sameModel } from "./generation-result";
/**
 * Query orchestration. classifyIntent only routes greetings and capability
 * questions. Off-topic / ungrounded questions are decided after retrieval via
 * evidence classification. not a weather/joke/recipe regex. Insufficient
 * evidence yields the deterministic string “Not in the indexed corpus.”
 */
import { createHash } from "node:crypto";
import { graphFirstRetrieve } from "./graph-first";
import { EXPLICIT_FOCUS_POLICY } from "./query-focus";
import { loadChunksByIds } from "./store.server";
import { EMPTY_EDITS, type GraphEdits, type GraphTrace } from "./graphify/edits";
import { citedSourceSlugs } from "./graphify/story";
import { EXAMPLE_QUESTIONS } from "./corpus";
import { negativeAnswer, refusalAnswer } from "./evidence";
import { embedQuery, GeminiError, generationModelLabel, streamGenerate } from "./gemini.server";
import { LOCAL_EMBED_MODEL, localEmbed, localEmbeddingsAvailable, selectedEmbedModel } from "./local-embed.server";
import { bumpCacheHit, experienceLog, findCachedAnswer, saveQueryResult, vectorGraphLookup, rememberRetrievedVectors } from "./graphify/persist.server";
import { resolveRuntime } from "./keys.server";
import { classifyIntent } from "./intents";
import { buildContext, retrieve, sessionIdf } from "./retrieve.server";
import { mustRefuse, planTurn, type SessionTurn, type TurnPlan } from "./session-intent";
import { jevSecondOpinion } from "./jev-decision";
import type { RetrieveResult } from "./retrieve-core";
import { getStorageStatus } from "./storage";
import { listDocuments, pendingEmbeddingCount, recordTrace } from "./store.server";
import { keepsWhatVisitorsType } from "./deployment-posture.server";
import { recordAskedQuestion } from "./suggested-questions.server";
import { generatedCoverage, readCitationMarkers } from "./trace";
import type { CoverageReport } from "./coverage-pack";
import { parseCorpusScope, SEED_CORPUS_ID } from "./corpus-scope";
import type {
  Citation,
  CoverageKind,
  DenseDiagnostics,
  EvidenceGate,
  ContextCoverage,
  EvidenceKind,
  LayerLatencies,
  RetrievalCandidate,
  RetrievedChunk,
  RetrievalMode,
  StorageStatus,
} from "./types";
import { EMBEDDING_MODEL } from "./types";
import { snippet } from "./text";
import { extractiveAnswer } from "./extractive";

export type QueryEvent =
  | ({ type: "graph" } & GraphTrace)
  | { type: "stage"; name: string }
  | {
      type: "sources";
      chunks: RetrievedChunk[];
      candidates: RetrievalCandidate[];
      pendingEmbeddings: number;
      contextTokens: number;
      dense?: DenseDiagnostics;
      evidence?: EvidenceKind;
      storage?: StorageStatus;
      scoreSemantics?: string;
      actualMode?: RetrievalMode;
      stages?: RetrieveResult["stages"];
      corpusId?: string | null;
      corpusScope?: "corpus" | "all";
      evidenceGate?: EvidenceGate;
      contextCoverage?: ContextCoverage | null;
    }
  | { type: "intent"; plan: TurnPlan }
  | { type: "token"; text: string }
  | {
      type: "done";
      answer: string;
      refused: boolean;
      citations: Citation[];
      /** Source numbers the answer cites that name no retrieved passage. */
      invalidCitations?: number[];
      latencies: LayerLatencies;
      model: string;
      embeddingModel: string | null;
      intent: string;
      coverage: CoverageKind;
      answerKind?: "source_excerpts";
      answerCompleteness?: "unassessed";
      /** Set when a stage failed and a weaker but still grounded answer was served instead. */
      degraded?: { stage: "generation"; reason: string };
      candidates: RetrievalCandidate[];
      contextTokens: number;
      cacheHit?: boolean;
      graphSlugs?: string[];
      dense?: DenseDiagnostics;
      evidence?: EvidenceKind;
      storage?: StorageStatus;
      scoreSemantics?: string;
      actualMode?: RetrievalMode;
      stages?: RetrieveResult["stages"];
      corpusId?: string | null;
      corpusScope?: "corpus" | "all";
      evidenceGate?: EvidenceGate;
      contextCoverage?: ContextCoverage | null;
    }
  | { type: "error"; message: string };

function compactCoverage(report: CoverageReport | null | undefined): ContextCoverage | null {
  return report ? { covered: report.covered, missing: report.missing, ratio: report.ratio } : null;
}

function citationsFrom(answer: string, chunks: RetrievedChunk[]): Citation[] {
  return readCitationMarkers(answer, chunks.length).valid
    .map((n) => {
      const chunk = chunks[n - 1];
      if (!chunk) return null;
      return {
        sourceIndex: n,
        chunkId: chunk.chunkId,
        documentId: chunk.documentId,
        title: chunk.title,
        textSnippet: snippet(chunk.text),
      };
    })
    .filter((c): c is Citation => Boolean(c));
}

function markCited(
  candidates: RetrievalCandidate[],
  citations: Citation[],
): RetrievalCandidate[] {
  const citedIds = new Set(citations.map((c) => c.chunkId));
  return candidates.map((c) => ({ ...c, cited: citedIds.has(c.chunkId) }));
}

function guideDone(
  answer: string,
  intent: string,
  latencies: LayerLatencies,
): Extract<QueryEvent, { type: "done" }> {
  return {
    type: "done",
    answer,
    refused: false,
    citations: [],
    latencies,
    model: "console-guide",
    embeddingModel: null,
    intent,
    coverage: "guide",
    candidates: [],
    contextTokens: 0,
  };
}

async function recordQueryTrace(
  trace: Parameters<typeof recordTrace>[0],
  signal?: AbortSignal,
): Promise<void> {
  try {
    if (keepsWhatVisitorsType()) await recordTrace(trace);
  } catch {
    // A database error can carry the query parameters, including source text.
    console.warn("IntelliRAG could not persist a query trace.");
  }
  signal?.throwIfAborted();
}

/**
 * Bookkeeping around an answer (cache writes, hit counts) must never cost the
 * visitor the answer itself. Failures are logged without the error object: a
 * database error can carry the query parameters, including source text.
 */
async function bestEffort(label: string, work: () => Promise<unknown>): Promise<void> {
  try {
    await work();
  } catch {
    console.warn(`IntelliRAG could not ${label}.`);
  }
}

export async function runQueryStream(
  input: {
    question: string;
    retrievalMode?: RetrievalMode;
    topK?: number;
    skipCache?: boolean;
    graphEdits?: GraphEdits;
    corpus?: string | null;
    /** Earlier turns of this conversation, oldest first (see session-intent.ts). */
    history?: SessionTurn[];
  },
  emit: (event: QueryEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const started = performance.now();
  const question = input.question.trim();
  if (!question) {
    emit({ type: "error", message: "Ask a question first." });
    return;
  }
  const intent = classifyIntent(question);
  const corpusScope = parseCorpusScope(input.corpus);
  const corpusKey = corpusScope.kind === "all" ? "all" : corpusScope.corpusId;
  const documents = await listDocuments();
  const scopedDocuments =
    corpusScope.kind === "all" ? documents : documents.filter((d) => d.corpusId === corpusScope.corpusId);
  const storage = getStorageStatus();

  const keeps = keepsWhatVisitorsType();
  if (keeps && intent !== "greeting" && intent !== "capability" && corpusScope.kind === "corpus") {
    void recordAskedQuestion({
      corpusId: corpusScope.corpusId,
      question,
      documentSlug: scopedDocuments[0]?.slug ?? null,
    }).catch(() => undefined);
  }

  if (corpusScope.kind === "corpus" && corpusScope.corpusId !== SEED_CORPUS_ID && !scopedDocuments.length) {
    emit({ type: "error", message: "Your selected source is no longer available. Refresh the source list and import it again. This is a storage problem, not evidence that your document lacks the answer. Persistent Postgres is required to keep imports across server restarts." });
    return;
  }

  if (intent === "greeting") {
    emit(
      guideDone(
        "Hey. I’m IntelliRAG. Indexed runbooks cover Kubernetes, asyncio, databases, Docker, Git, Redis, HTTP caching, Linux, Node, and SRE. I cite those sources when retrieval finds support. Questions without corpus evidence are refused. I will not answer from model memory and pretend it was grounded.\n\nTry: “What caused the Kubernetes pod scheduling failures?”",
        intent,
        { guide: performance.now() - started },
      ),
    );
    return;
  }

  if (intent === "capability") {
    const lines = [
      "I answer from indexed lab docs with citations. If retrieval finds no supporting evidence, I say “Not in the indexed corpus.” and do not invent citations.",
      "",
      "Indexed sources:",
      ...scopedDocuments.map((d) => `- ${d.title} (${d.embeddedCount}/${d.chunkCount} chunks embedded)`),
      storage.warning ? `\nStorage: ${storage.warning}` : "",
      "",
      "Try:",
      ...EXAMPLE_QUESTIONS.slice(0, 3).map((q) => `“${q}”`),
    ];
    emit(guideDone(lines.filter(Boolean).join("\n"), intent, { guide: performance.now() - started }));
    return;
  }

  // A follow-up is searched as what it means in this conversation, not as its
  // few words. The plan says why, and the client shows it under the question.
  let plan: TurnPlan | null = null;
  if (input.history?.length) {
    plan = planTurn(question, input.history, await sessionIdf(input.corpus ?? SEED_CORPUS_ID));
    emit({ type: "intent", plan });
  }
  const searchQuery = plan?.usedContext ? plan.resolved : question;

  const runtime = resolveRuntime();
  const edits = input.graphEdits ?? EMPTY_EDITS;
  // Source revisions are checked by ensureGraph. Settings and credentials isolate answer variants.
  const policy = createHash("sha256").update(JSON.stringify({ version: runtime.generate ? 7 : 9, evidencePolicy: EXPLICIT_FOCUS_POLICY, mode: input.retrievalMode ?? "hybrid", topK: input.topK ?? 5,
    model: runtime.generate ? generationModelLabel(runtime.generate.provider) : "extractive", runtime, edits })).digest("hex");
  const graphStart = performance.now();
  emit({ type: "stage", name: "graph-lookup" });
  // The cache is keyed by what was searched: "and if it's running?" means
  // something different in every conversation.
  const graphLook = await findCachedAnswer(searchQuery, corpusKey, { policy, edits, skipCache: input.skipCache });
  emit({ type: "graph", nodes: graphLook.subgraph.nodes, links: graphLook.subgraph.links, slugs: graphLook.preferred,
    cache: input.skipCache ? "bypass" : graphLook.hit ? "hit" : "miss", durationMs: performance.now() - graphStart });
  if (graphLook.hit?.answer) {
    const graphMs = performance.now() - started;
    emit({ type: "stage", name: "graph-cache" });
    const chunks = (graphLook.hit.chunks as RetrievedChunk[]) ?? [];
    const candidates = (graphLook.hit.candidates as RetrievalCandidate[]) ?? [];
    emit({
      type: "sources",
      chunks,
      candidates,
      pendingEmbeddings: await pendingEmbeddingCount(selectedEmbedModel(Boolean(runtime.embed))),
      contextTokens: graphLook.hit.contextTokens,
      storage,
    });
    emit({ type: "token", text: graphLook.hit.answer });
    const { questionHash } = graphLook.hit;
    await bestEffort("count a cache hit", () => bumpCacheHit(questionHash, corpusKey, policy));
    emit({
      type: "done",
      answer: graphLook.hit.answer,
      refused: graphLook.hit.coverage === "refused",
      citations: (graphLook.hit.citations as Citation[]) ?? [],
      latencies: { graph: graphMs },
      model: "graphify-cache",
      corpusId: corpusKey,
      corpusScope: corpusScope.kind,
      embeddingModel: null,
      intent,
      coverage: (graphLook.hit.coverage as CoverageKind) || "grounded",
      ...(graphLook.hit.answerKind === "source_excerpts" ? { answerKind: "source_excerpts" as const, answerCompleteness: "unassessed" as const } : {}),
      candidates,
      contextTokens: graphLook.hit.contextTokens,
      cacheHit: true,
      graphSlugs: graphLook.hit.sourceSlugs,
      storage,
    });
    return;
  }

  emit({ type: "stage", name: "retrieving" });

  const embedStart = performance.now();
  let queryVector: number[] | null = null;
  let embeddingModel: string | null = null;
  const requested = input.retrievalMode ?? "hybrid";
  const canDense = storage.denseAvailable && requested !== "keyword";

  if (canDense) {
    if (runtime.embed) {
      try {
        const embedded = await embedQuery(searchQuery, signal);
        queryVector = embedded.vector;
        embeddingModel = embedded.model;
      } catch (err) {
        signal?.throwIfAborted();
        if (requested === "dense") {
          const message = err instanceof GeminiError ? err.message : "Embedding failed";
          emit({ type: "error", message });
          return;
        }
      }
    } else if (await localEmbeddingsAvailable()) {
      // No hosted key: embed the query on this machine with the same local
      // model the ingest fallback stores, so the vectors actually match.
      try {
        const [vec] = await localEmbed([searchQuery], "query");
        if (vec?.length) {
          queryVector = Array.from(vec);
          embeddingModel = LOCAL_EMBED_MODEL;
        }
      } catch (err) {
        signal?.throwIfAborted();
        if (requested === "dense") {
          emit({ type: "error", message: "Local embedding failed" });
          return;
        }
      }
    }
  }
  signal?.throwIfAborted();
  const embedMs = performance.now() - embedStart;

  const mode: RetrievalMode = queryVector && requested !== "keyword" ? requested : "keyword";
  emit({type:"stage",name:"graph-vector-lookup"});
  const retrievalOptions={query:searchQuery,queryVector,mode,topK:input.topK??5,embeddingModel:embeddingModel??EMBEDDING_MODEL,preferredSlugs:graphLook.preferred,corpus:input.corpus??SEED_CORPUS_ID,experience:await experienceLog()};
  const routed=await graphFirstRetrieve({...retrievalOptions,storage,scope:corpusScope},{
    lookup:vectorGraphLookup,fetch:loadChunksByIds,full:()=>retrieve(retrievalOptions),
  });
  const retrieved=routed.result;
  emit({type:"graph",nodes:graphLook.subgraph.nodes,links:graphLook.subgraph.links,slugs:graphLook.preferred,
    cache:input.skipCache?"bypass":"miss",durationMs:routed.vectorTrace.durationMs,vector:routed.vectorTrace});
  const pending = await pendingEmbeddingCount(selectedEmbedModel(Boolean(runtime.embed)));
  emit({
    type: "sources",
    chunks: retrieved.chunks,
    candidates: retrieved.candidates,
    pendingEmbeddings: pending,
    contextTokens: retrieved.contextTokens,
    dense: retrieved.dense,
    evidence: retrieved.evidence,
    storage,
    scoreSemantics: retrieved.trace.scoreSemantics,
    actualMode: retrieved.actualMode,
    stages: retrieved.stages,
    corpusId: retrieved.corpusId,
    corpusScope: retrieved.corpusScope,
    evidenceGate: retrieved.evidenceGate,
    contextCoverage: compactCoverage(retrieved.coverage),
  });

  let evidenceKind = retrieved.evidence;
  // Context may find passages; it may not make an unsupported question look
  // answered. If none of them mention what this turn itself asks, refuse.
  if (plan && evidenceKind !== "insufficient" && mustRefuse(plan, retrieved.chunks.map((c) => `${c.heading ?? ""}\n${c.text}`))) {
    evidenceKind = "insufficient";
  }
  // Optional Jev second opinion (JEV_DECISION=1 + TYPESAFE_API_KEY). Monotonic:
  // can only tighten a "positive" gate to refuse/clarify, never loosen.
  const jev = await jevSecondOpinion({
    question,
    passages: retrieved.chunks.slice(0, 5),
    gate: { ...retrieved.evidenceGate, kind: evidenceKind },
  });
  evidenceKind = jev.kind;
  if (queryVector && embeddingModel && evidenceKind==="positive" && retrieved.chunks.length) {
    try { await rememberRetrievedVectors(retrieved.chunks.map(c=>c.chunkId),embeddingModel,queryVector.length,corpusKey); }
    catch { /* A learning-store failure must not break fresh source-grounded answers. */ }
  }


  if (evidenceKind === "insufficient" || retrieved.chunks.length === 0) {
    const answer = refusalAnswer(retrieved.absentTerms);
    emit({ type: "token", text: answer });
    const latencies = {
      embed: embedMs,
      dense: retrieved.denseMs,
      keyword: retrieved.keywordMs,
      rerank: retrieved.rerankMs,
      assemble: retrieved.assembleMs,
      generate: 0,
    };
    await recordQueryTrace({
      question,
      retrievalMode: retrieved.actualMode,
      answer,
      refused: true,
      model: "grounding-gate",
      embeddingModel: embeddingModel ?? "none",
      layerLatencies: latencies,
      citationCount: 0,
      totalLatencyMs: performance.now() - started,
    }, signal);
    emit({
      type: "done",
      answer,
      refused: true,
      citations: [],
      latencies,
      model: "grounding-gate",
      embeddingModel,
      intent,
      coverage: "refused",
      candidates: retrieved.candidates,
      contextTokens: 0,
      cacheHit: false,
      graphSlugs: graphLook.preferred,
      dense: retrieved.dense,
      evidence: "insufficient",
      storage,
      scoreSemantics: retrieved.trace.scoreSemantics,
      actualMode: retrieved.actualMode,
      stages: retrieved.stages,
      corpusId: retrieved.corpusId,
      corpusScope: retrieved.corpusScope,
      evidenceGate: retrieved.evidenceGate,
      contextCoverage: compactCoverage(retrieved.coverage),
    });
    return;
  }

  if (evidenceKind === "negative_not_found") {
    const answer = negativeAnswer(retrieved.chunks[0]!.title, retrieved.probe || "that");
    emit({ type: "token", text: answer });
    const citations = citationsFrom(answer, retrieved.chunks);
    const candidates = markCited(retrieved.candidates, citations);
    const latencies = {
      embed: embedMs,
      dense: retrieved.denseMs,
      keyword: retrieved.keywordMs,
      rerank: retrieved.rerankMs,
      assemble: retrieved.assembleMs,
      generate: 0,
    };
    await recordQueryTrace({
      question,
      retrievalMode: retrieved.actualMode,
      answer,
      refused: false,
      model: "negative-evidence",
      embeddingModel: embeddingModel ?? "none",
      layerLatencies: latencies,
      citationCount: citations.length,
      totalLatencyMs: performance.now() - started,
    }, signal);
    emit({
      type: "done",
      answer,
      refused: false,
      citations,
      latencies,
      model: "negative-evidence",
      embeddingModel,
      intent,
      coverage: "grounded",
      candidates,
      contextTokens: retrieved.contextTokens,
      cacheHit: false,
      dense: retrieved.dense,
      evidence: "negative_not_found",
      storage,
      scoreSemantics: retrieved.trace.scoreSemantics,
      actualMode: retrieved.actualMode,
      stages: retrieved.stages,
      corpusId: retrieved.corpusId,
      corpusScope: retrieved.corpusScope,
      evidenceGate: retrieved.evidenceGate,
      contextCoverage: compactCoverage(retrieved.coverage),
    });
    return;
  }

  // The answer that needs no model: the source's own lines, cited. It serves
  // the no-key path, and it is what a failed generation falls back to.
  const answerFromSource = async (failure?: { reason: string; generateMs: number }) => {
    const quoted = extractiveAnswer(question, retrieved.chunks);
    const answer = failure ? `_${failure.reason} These are the source's own lines instead._\n\n${quoted}` : quoted;
    // After a failure the client may already hold half an answer; `done`
    // replaces it whole, so nothing more is appended to that text here.
    if (!failure) emit({ type: "token", text: answer });
    const citations: Citation[] = retrieved.chunks.slice(0, 3).map((chunk, index) => ({
      sourceIndex: index + 1, chunkId: chunk.chunkId, documentId: chunk.documentId,
      title: chunk.title, textSnippet: snippet(chunk.text),
      excerptRange: { basis: "packed_chunk", start: 0, end: chunk.text.length },
    }));
    const candidates = markCited(retrieved.candidates, citations);
    const latencies = {
      embed: embedMs,
      dense: retrieved.denseMs,
      keyword: retrieved.keywordMs,
      rerank: retrieved.rerankMs,
      assemble: retrieved.assembleMs,
      generate: failure?.generateMs ?? 0,
    };
    await recordQueryTrace({
      question,
      retrievalMode: retrieved.actualMode,
      answer,
      refused: false,
      model: "extractive",
      embeddingModel: embeddingModel ?? "none",
      layerLatencies: latencies,
      citationCount: citations.length,
      totalLatencyMs: performance.now() - started,
    }, signal);
    // A fallback is never cached: the next ask should try the model again.
    if (keeps && !input.skipCache && !failure) {
      const sourceSlugs = citedSourceSlugs(retrieved.chunks, citations);
      // Keyed by what was searched (the resolved follow-up), the same text the
      // lookup above asks about, so an identical follow-up can hit it again.
      await bestEffort("cache an answer", () => saveQueryResult({ question: searchQuery, policy, answer, sourceNodes: sourceSlugs.map(s => `doc:${s}`), sourceSlugs,
        coverage: "grounded", answerKind: "source_excerpts", citations, candidates, chunks: retrieved.chunks,
        contextTokens: retrieved.contextTokens, corpusId: corpusKey }));
    }
    emit({
      type: "done",
      answer,
      refused: false,
      citations,
      latencies,
      model: "extractive",
      embeddingModel,
      intent,
      coverage: "grounded",
      answerKind: "source_excerpts",
      answerCompleteness: "unassessed",
      ...(failure ? { degraded: { stage: "generation" as const, reason: failure.reason } } : {}),
      candidates,
      contextTokens: retrieved.contextTokens,
      cacheHit: false,
      dense: retrieved.dense,
      evidence: evidenceKind,
      storage,
      scoreSemantics: retrieved.trace.scoreSemantics,
      actualMode: retrieved.actualMode,
      stages: retrieved.stages,
      corpusId: retrieved.corpusId,
      corpusScope: retrieved.corpusScope,
      evidenceGate: retrieved.evidenceGate,
      contextCoverage: compactCoverage(retrieved.coverage),
    });
  };

  if (!runtime.generate) {
    await answerFromSource();
    return;
  }

  emit({ type: "stage", name: "generating" });
  const promptKind = evidenceKind === "ambiguous" ? "ambiguous" : "positive";
  const promptQuestion = plan?.usedContext
    ? `Earlier in this conversation: ${input.history!.filter((t) => !t.refused).slice(-4).map((t) => `"${t.query}"`).join(", ")}.\nQuestion: ${question}`
    : question;
  const { system, user } = buildContext(promptQuestion, retrieved.chunks, promptKind);
  const genStart = performance.now();
  let answer = "";
  const served = new Set<string>();
  try {
    answer = await streamGenerate({
      onServed: (model) => served.add(model),
      system,
      user,
      signal,
      onToken: (text) => emit({ type: "token", text }),
    });
  } catch (err) {
    const message = err instanceof GeminiError || err instanceof GenerationError ? err.message : "Generation failed";
    if (err instanceof GenerationError) console.info("[generation]", JSON.stringify({ outcome: err.reason, usage: err.usage ?? null }));
    signal?.throwIfAborted();
    // A provider's content block is a decision, not an outage: respect it.
    if (err instanceof GenerationError && err.reason === "content_filtered") {
      emit({ type: "error", message });
      return;
    }
    // The evidence was already found and gated. Losing the model costs the
    // written prose, never the cited lines.
    await answerFromSource({ reason: /[.!?]$/.test(message) ? message : `${message}.`, generateMs: performance.now() - genStart });
    return;
  }
  const generateMs = performance.now() - genStart;
  // Grounded means cited: an answer that cites no retrieved passage, or cites
  // a passage number that was never retrieved, is not shown as a cited answer.
  const assessed = generatedCoverage(answer, retrieved.chunks.length);
  const ungrounded = assessed.refused;
  const citations = ungrounded ? [] : citationsFrom(answer, retrieved.chunks);
  const candidates = markCited(retrieved.candidates, citations);
  const coverage = assessed.coverage;
  const invalidCitations = assessed.invalid.length ? { invalidCitations: assessed.invalid } : {};
  const latencies = {
    embed: embedMs,
    dense: retrieved.denseMs,
    keyword: retrieved.keywordMs,
    rerank: retrieved.rerankMs,
    assemble: retrieved.assembleMs,
    generate: generateMs,
  };
  const modelUsed = generationModelLabel(runtime.generate.provider);
  if ([...served].some((m) => !sameModel(modelUsed, m))) console.warn("[generation]", JSON.stringify({ outcome: "different_model", asked: modelUsed, served: [...served] }));
  await recordQueryTrace({
    question,
    retrievalMode: retrieved.actualMode,
    answer,
    refused: ungrounded,
    model: recordedModel(modelUsed, served),
    embeddingModel: embeddingModel ?? "none",
    layerLatencies: latencies,
    citationCount: citations.length,
    totalLatencyMs: performance.now() - started,
  }, signal);
  const sourceSlugs = citedSourceSlugs(retrieved.chunks, citations);
  const sourceNodes = sourceSlugs.map((s) => `doc:${s}`);
  if (keeps && !input.skipCache) await bestEffort("cache an answer", () => saveQueryResult({
    question: searchQuery,
    policy,
    answer,
    sourceNodes,
    sourceSlugs,
    coverage,
    citations,
    candidates,
    chunks: retrieved.chunks,
    contextTokens: retrieved.contextTokens,
    corpusId: corpusKey,
  }));
  emit({
    type: "done",
    answer,
    refused: ungrounded,
    citations,
    ...invalidCitations,
    latencies,
    model: modelUsed,
    embeddingModel,
    intent,
    coverage,
    candidates,
    contextTokens: retrieved.contextTokens,
    cacheHit: false,
    graphSlugs: graphLook.preferred,
    dense: retrieved.dense,
    evidence: evidenceKind,
    storage,
    scoreSemantics: retrieved.trace.scoreSemantics,
    actualMode: retrieved.actualMode,
    stages: retrieved.stages,
    corpusId: retrieved.corpusId,
    corpusScope: retrieved.corpusScope,
    evidenceGate: retrieved.evidenceGate,
    contextCoverage: compactCoverage(retrieved.coverage),
  });
}
