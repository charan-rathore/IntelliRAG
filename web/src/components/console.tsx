import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ArrowUp,
  Copy,
  KeyRound,
  LoaderCircle,
  Lock,
  Plus,
  Search,
  ShieldAlert,
  X,
} from "lucide-react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { AnswerFeedback } from "@/components/rag/answer-feedback";
import { IntentLine } from "@/components/rag/intent-line";
import { historyFrom } from "@/lib/rag/conversation";
import type { TurnPlan } from "@/lib/rag/session-intent";
import { CoverageChip } from "@/components/rag/coverage-chip";
import { ContextCoverageLine } from "@/components/rag/context-coverage";
import { loadGraphEdits, type GraphTrace } from "@/lib/rag/graphify/edits";
import { VectorPaths } from "@/components/rag/vector-paths";
import { KnowledgeGraph } from "@/components/rag/knowledge-graph";
import { LatencyWaterfall } from "@/components/rag/latency-waterfall";
import { FirstRunCoach, RunPreview, SuggestedQuestions, WelcomeOnboarding } from "@/components/rag/onboarding";
import { ProductTour } from "@/components/rag/product-tour";
import { PackedSources, SourceInspector } from "@/components/rag/source-inspector";
import { MoreMenu } from "@/components/rag/more-menu";
import { DemoBanner } from "@/components/rag/demo-banner";
import { StageStepper } from "@/components/rag/stage-stepper";
import { formatAnswerHtml, formatSourceExcerptsHtml } from "@/lib/rag/answer";
import { PASSAGES_DIVIDER } from "@/lib/rag/extractive";
import {
  embedNextBatch,
  getCorpusSuggestions,
  getLabSnapshot,
  ingestPastedDocument,
  ingestRemoteUrl,
  removeDocument,
  submitGraphFeedback,
  submitSourcePick,
} from "@/lib/rag/functions";
import { REPO_DEMO_CORPUS, REPO_DEMO_QUESTION } from "@/lib/rag/repo-demo";
import { ALL_CORPORA, SEED_CORPUS_ID, corpusLabel } from "@/lib/rag/corpus-scope";
import type { GraphOutcome } from "@/lib/rag/graphify/schema";
import {
  forgetLegacyClientKeys,
  loadCoachDismissed,
  loadRetrievalMode,
  loadTopK,
  loadViewMode,
  persistCoachDismissed,
  RETRIEVAL_MODE_STORAGE,
  TOP_K_STORAGE,
  VIEW_MODE_STORAGE,
} from "@/lib/rag/client-key";
import type { SuggestedQuestion } from "@/lib/rag/predict-questions";
import type {
  AuditFinding,
  Citation,
  ConsoleView,
  CoverageKind,
  DenseDiagnostics,
  DocumentHealth,
  EvidenceGate,
  ContextCoverage,
  EvidenceKind,
  LayerLatencies,
  RetrievalCandidate,
  RetrievedChunk,
  RetrievalMode,
  StaleReason,
  StorageStatus,
} from "@/lib/rag/types";
import { cn } from "@/lib/utils";
import { SearchPalette } from "@/components/rag/search-palette";
import { readLabIntent } from "@/lib/landing-intent";
import { MemoryPanel } from "@/components/rag/memory-panel";
import { LogoMark } from "@/components/brand/logo-mark";
import { Wordmark } from "@/components/brand/wordmark";

type Snapshot = Awaited<ReturnType<typeof getLabSnapshot>>;

type Message = {
  id: string;
  role: "user" | "assistant";
  text: string;
  citations?: Citation[];
  chunks?: RetrievedChunk[];
  candidates?: RetrievalCandidate[];
  latencies?: LayerLatencies;
  stage?: string;
  error?: string;
  pendingEmbeddings?: number;
  coverage?: CoverageKind;
  answerKind?: "source_excerpts";
  answerCompleteness?: "unassessed";
  contextTokens?: number;
  cacheHit?: boolean;
  graphSlugs?: string[];
  graphTrace?: GraphTrace;
  dense?: DenseDiagnostics;
  evidence?: EvidenceKind;
  storage?: StorageStatus;
  scoreSemantics?: string;
  actualMode?: RetrievalMode;
  corpusId?: string | null;
  corpusScope?: "corpus" | "all";
  evidenceGate?: EvidenceGate;
  contextCoverage?: ContextCoverage | null;
  feedback?: GraphOutcome | null;
  asked?: string;
  intent?: TurnPlan;
  /** Passages the person marked as answering this question. */
  picked?: string[];
};

const STALE_LABEL: Record<StaleReason, string> = {
  missing_embeddings: "Missing vectors",
  model_mismatch: "Model mismatch",
  never_indexed: "Never indexed",
  age: "Aging",
  ephemeral_storage: "Ephemeral (no DATABASE_URL)",
};

const EXPECTED_WITHOUT_DENSE: StaleReason[] = [
  "ephemeral_storage",
  "missing_embeddings",
  "never_indexed",
];

function visibleStaleReasons(reasons: StaleReason[], denseAvailable: boolean): StaleReason[] {
  if (denseAvailable) return reasons;
  return reasons.filter((r) => !EXPECTED_WITHOUT_DENSE.includes(r));
}

function formatMs(ms?: number) {
  if (ms == null || Number.isNaN(ms)) return ", ";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(1)} s`;
}

function parseSseChunk(buffer: string, onEvent: (event: string, data: unknown) => void) {
  const parts = buffer.split("\n\n");
  const rest = parts.pop() ?? "";
  for (const part of parts) {
    let event = "message";
    const dataLines: string[] = [];
    for (const line of part.split("\n")) {
      if (line.startsWith("event:")) event = line.slice(6).trim();
      if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
    }
    if (!dataLines.length) continue;
    try {
      onEvent(event, JSON.parse(dataLines.join("")));
    } catch {
      // ignore
    }
  }
  return rest;
}

export function Console({ initial }: { initial: Snapshot }) {
  const [snapshot, setSnapshot] = useState(initial);
  const [geminiDraft, setGeminiDraft] = useState("");
  const [openrouterDraft, setOpenrouterDraft] = useState("");
  const [keyError, setKeyError] = useState<string | null>(null);
  const [keyBusy, setKeyBusy] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [desktop, setDesktop] = useState(false);
  useEffect(() => { const media = matchMedia('(min-width: 1024px)'); const update = () => setDesktop(media.matches); update(); media.addEventListener('change', update); return () => media.removeEventListener('change', update); }, []);
  // On a wide screen the space is used: sources on the left, evidence and
  // graph on the right, the conversation in the middle.
  const [graphOpen, setGraphOpen] = useState(false);
  const [corpusOpen, setCorpusOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchSeed, setSearchSeed] = useState("");
  const [memoryOpen, setMemoryOpen] = useState(false);
  const [auditOpen, setAuditOpen] = useState(false);
  const [mode, setMode] = useState<RetrievalMode>("hybrid");
  const [topK, setTopK] = useState(5);
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  // Where the current topic starts: "New topic" moves it to the end, so the next
  // question is searched on its own.
  const [topicFrom, setTopicFrom] = useState(0);
  const [busy, setBusy] = useState(false);
  const [indexing, setIndexing] = useState(false);
  const [indexStop, setIndexStop] = useState<{ message: string; remaining: number } | null>(null);
  const [ingestUrl, setIngestUrl] = useState("");
  const [ingestBody, setIngestBody] = useState("");
  const [ingestTitle, setIngestTitle] = useState("Pasted document");
  const [ingestBusy, setIngestBusy] = useState(false);
  const [ingestError, setIngestError] = useState<string | null>(null);
  // A successful import that still needs saying (a provider fell back).
  const [ingestNotice, setIngestNotice] = useState<string | null>(null);
  const [evalBusy, setEvalBusy] = useState(false);
  const [evalError, setEvalError] = useState<string | null>(null);
  const [evalReport, setEvalReport] = useState<Snapshot["lastEval"]>(initial.lastEval);
  const [view, setView] = useState<ConsoleView>("reading");
  const [corpus, setCorpus] = useState(REPO_DEMO_CORPUS);
  const [coachOpen, setCoachOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const [suggestions, setSuggestions] = useState<SuggestedQuestion[]>(initial.suggestions ?? []);
  const threadRef = useRef<HTMLDivElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const indexLoop = useRef(false);

  const hasKey = snapshot.hasServerKey;
  const posture = snapshot.deployment;
  const demo = posture.mode === "demo";
  const denseAvailable = snapshot.storage?.denseAvailable !== false;
  const staleCount = snapshot.documents.filter(
    (d) => visibleStaleReasons(d.staleReasons, denseAvailable).length > 0,
  ).length;
  const asked = messages.filter((m) => m.role === "user").map((m) => m.text);
  const followUps = suggestions
    .map((s) => s.question)
    .filter((q) => !asked.includes(q))
    .slice(0, 3);

  const refreshSuggestions = useCallback(async (corpusId: string) => {
    try {
      const next = await getCorpusSuggestions({ data: { corpusId, limit: 6 } });
      setSuggestions(next);
    } catch {
      // keep prior suggestions if the sidecar is unavailable
    }
  }, []);

  const refresh = useCallback(async () => {
    const next = await getLabSnapshot();
    setSnapshot(next);
    if (next.lastEval) setEvalReport(next.lastEval);
    return next;
  }, []);

  useEffect(() => {
    void refreshSuggestions(corpus);
  }, [corpus, refreshSuggestions]);

  const runEval = useCallback(async () => {
    setEvalBusy(true);
    setEvalError(null);
    try {
      const res = await fetch("/api/eval", { method: "POST" });
      const report = (await res.json()) as Snapshot["lastEval"] & { message?: string; verdict?: string };
      if (!res.ok) {
        throw new Error(report?.message || "Eval failed");
      }
      setEvalReport(report);
      await refresh();
    } catch (err) {
      setEvalError(err instanceof Error ? err.message : "Eval failed");
    } finally {
      setEvalBusy(false);
    }
  }, [refresh]);

  const runIndexLoop = useCallback(async () => {
      if (indexLoop.current) return;
      indexLoop.current = true;
      setIndexing(true);
      setIndexStop(null);
      try {
        let remaining = 1;
        while (remaining > 0) {
          const result = await embedNextBatch({ data: {} });
          remaining = result.remaining;
          await refresh();
          if (result.stop) {
            setIndexStop({ message: result.stop.message, remaining: result.remaining });
            break;
          }
          if (result.embedded === 0) break;
        }
      } catch {
        await refresh();
      } finally {
        indexLoop.current = false;
        setIndexing(false);
      }
    }, [refresh]);

  useEffect(() => {
    forgetLegacyClientKeys();
    setMode(loadRetrievalMode());
    setTopK(loadTopK());
    setView(loadViewMode());
    setCoachOpen(!loadCoachDismissed());
    // The tour is opt-in: an automatic overlay can steal focus during ingestion.
    if (initial.hasServerKey && initial.storage?.denseAvailable !== false) {
      void runIndexLoop();
    }
  }, [initial.hasServerKey, initial.storage?.denseAvailable, runIndexLoop]);

  // When a question is asked, bring it to the top of the view and leave it
  // there while the answer streams in underneath. Streaming tokens never move
  // the page: the reader stays where they are.
  const lastAskedId = useMemo(() => [...messages].reverse().find((m) => m.role === "user")?.id, [messages]);
  useEffect(() => {
    const el = threadRef.current;
    if (!el) return;
    if (!lastAskedId) {
      el.scrollTo({ top: 0 });
      return;
    }
    const turn = el.querySelector<HTMLElement>(`[data-turn="${CSS.escape(lastAskedId)}"]`);
    if (!turn) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ top: Math.max(0, turn.offsetTop - 16), behavior: reduce ? "auto" : "smooth" });
  }, [lastAskedId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); setSearchOpen((o) => !o); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "TEXTAREA" || t.tagName === "INPUT")) return;
      e.preventDefault();
      taRef.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const saveKeys = async () => {
    setKeyBusy(true);
    setKeyError(null);
    try {
      const res = await fetch("/api/keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          gemini: geminiDraft.trim() || undefined,
          openrouter: openrouterDraft.trim() || undefined,
        }),
      });
      const status = (await res.json()) as Snapshot;
      if (!res.ok) throw new Error("Could not save keys");
      setGeminiDraft("");
      setOpenrouterDraft("");
      const next = await refresh();
      setSettingsOpen(false);
      if (status.hasServerKey || next.hasServerKey) {
        if (next.storage?.denseAvailable !== false) await runIndexLoop();
        void runEval();
      }
    } catch (err) {
      setKeyError(err instanceof Error ? err.message : "Could not save keys");
    } finally {
      setKeyBusy(false);
    }
  };

  const clearKeys = async (which: "gemini" | "openrouter") => {
    setKeyBusy(true);
    setKeyError(null);
    try {
      await fetch("/api/keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          which === "gemini" ? { clearGemini: true } : { clearOpenRouter: true },
        ),
      });
      await refresh();
    } catch (err) {
      setKeyError(err instanceof Error ? err.message : "Could not clear key");
    } finally {
      setKeyBusy(false);
    }
  };

  const dismissCoach = () => {
    persistCoachDismissed();
    setCoachOpen(false);
  };

  const ask = async (preset?: string, corpusOverride?: string) => {
    const q = (preset ?? question).trim();
    if (!q || busy) return;
    setQuestion("");
    setBusy(true);
    const userMsg: Message = { id: crypto.randomUUID(), role: "user", text: q };
    const asstId = crypto.randomUUID();
    const asst: Message = {
      id: asstId,
      role: "assistant",
      text: "",
      stage: "retrieving",
      asked: q,
    };
    const target = corpusOverride ?? corpus;
    const history = historyFrom(messages, target, topicFrom);
    setMessages((m) => [...m, userMsg, asst]);
    try {
      const res = await fetch("/api/query", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: q,
          ...(history.length ? { history } : {}),
          retrievalMode: mode,
          topK,
          corpus: corpusOverride ?? corpus,
          graphEdits: loadGraphEdits(),
        }),
      });
      if (!res.ok || !res.body) {
        throw new Error(`Query failed (${res.status})`);
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      const patch = (fn: (msg: Message) => Message) => {
        setMessages((all) => all.map((m) => (m.id === asstId ? fn(m) : m)));
      };
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        buf = parseSseChunk(buf, (_event, raw) => {
          const data = raw as Record<string, unknown>;
          if (data.type === "stage") {
            patch((m) => ({ ...m, stage: String(data.name) }));
          } else if (data.type === "intent") {
            patch((m) => ({ ...m, intent: data.plan as TurnPlan }));
          } else if (data.type === "graph") {
            patch(m => ({ ...m, graphTrace: data as unknown as GraphTrace }));
          } else if (data.type === "sources") {
            patch((m) => ({
              ...m,
              chunks: data.chunks as RetrievedChunk[],
              candidates: data.candidates as RetrievalCandidate[],
              pendingEmbeddings: data.pendingEmbeddings as number,
              contextTokens: data.contextTokens as number,
              dense: data.dense as DenseDiagnostics | undefined,
              evidence: data.evidence as EvidenceKind | undefined,
              storage: data.storage as StorageStatus | undefined,
              scoreSemantics: data.scoreSemantics as string | undefined,
              actualMode: data.actualMode as RetrievalMode | undefined,
              corpusId: data.corpusId as string | null | undefined,
              corpusScope: data.corpusScope as "corpus" | "all" | undefined,
              evidenceGate: data.evidenceGate as EvidenceGate | undefined,
              contextCoverage: data.contextCoverage as ContextCoverage | null | undefined,
              stage: "generating",
            }));
          } else if (data.type === "token") {
            patch((m) => ({
              ...m,
              text: m.text + String(data.text),
              stage: "generating",
            }));
          } else if (data.type === "done") {
            patch((m) => ({
              ...m,
              text: String(data.answer ?? m.text),
              citations: data.citations as Citation[],
              latencies: data.latencies as LayerLatencies,
              candidates: (data.candidates as RetrievalCandidate[]) ?? m.candidates,
              coverage: data.coverage as CoverageKind,
              answerKind: data.answerKind as "source_excerpts" | undefined,
              answerCompleteness: data.answerCompleteness as "unassessed" | undefined,
              contextTokens: data.contextTokens as number,
              cacheHit: Boolean(data.cacheHit),
              graphSlugs: data.graphSlugs as string[] | undefined,
              dense: (data.dense as DenseDiagnostics | undefined) ?? m.dense,
              evidence: (data.evidence as EvidenceKind | undefined) ?? m.evidence,
              storage: (data.storage as StorageStatus | undefined) ?? m.storage,
              scoreSemantics: (data.scoreSemantics as string | undefined) ?? m.scoreSemantics,
              actualMode: (data.actualMode as RetrievalMode | undefined) ?? m.actualMode,
              corpusId: (data.corpusId as string | null | undefined) ?? m.corpusId,
              evidenceGate: (data.evidenceGate as EvidenceGate | undefined) ?? m.evidenceGate,
              contextCoverage: (data.contextCoverage as ContextCoverage | null | undefined) ?? m.contextCoverage,
              stage: undefined,
            }));
          } else if (data.type === "error") {
            patch((m) => ({
              ...m,
              error: String(data.message),
              stage: undefined,
            }));
          }
        });
      }
      void refresh();
      void refreshSuggestions(corpusOverride ?? corpus);
    } catch (err) {
      setMessages((all) =>
        all.map((m) =>
          m.id === asstId
            ? { ...m, error: err instanceof Error ? err.message : "Query failed", stage: undefined }
            : m,
        ),
      );
    } finally {
      setBusy(false);
    }
  };

  // /lab?q=… (the landing page's console and use-case links) asks that
  // question once on arrival; /lab?search=… opens code search with the text.
  // Either is dropped from the address so a reload doesn't repeat it.
  const askedFromUrl = useRef(false);
  useEffect(() => {
    if (askedFromUrl.current) return;
    askedFromUrl.current = true;
    const intent = readLabIntent(window.location.href);
    const url = new URL(window.location.href);
    url.searchParams.delete("q");
    url.searchParams.delete("search");
    if (!intent) return;
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    if (intent.kind === "search") {
      setSearchSeed(intent.text);
      setSearchOpen(true);
    } else void ask(intent.text);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const runDemo = (q: string) => {
    setView("lab");
    setCorpus(SEED_CORPUS_ID);
    window.localStorage.setItem(VIEW_MODE_STORAGE, "lab");
    void ask(q, SEED_CORPUS_ID);
  };

  const runRepositoryDemo = async () => {
    if (busy || ingestBusy) return;
    setIngestError(null);
    setIngestNotice(null);
    setCorpus(REPO_DEMO_CORPUS);
    await ask(REPO_DEMO_QUESTION, REPO_DEMO_CORPUS);
  };

  const ingestRemote = async () => {
    if (!ingestUrl.trim()) return;
    setIngestBusy(true);
    setIngestError(null);
    setIngestNotice(null);
    try {
      const result = await ingestRemoteUrl({ data: { url: ingestUrl.trim() } });
      setIngestNotice(result && "notice" in result && typeof result.notice === "string" ? result.notice : null);
      if (result && "corpusId" in result && typeof result.corpusId === "string") {
        setCorpus(result.corpusId);
      }
      setIngestUrl("");
      const next = await refresh();
      await refreshSuggestions(
        "corpusId" in result && typeof result.corpusId === "string" ? result.corpusId : corpus,
      );
      if (snapshot.embeddingVia && next.pendingEmbeddings > 0) await runIndexLoop();
    } catch (err) {
      setIngestError(err instanceof Error ? err.message : "Ingest failed");
    } finally {
      setIngestBusy(false);
    }
  };

  const ingestPaste = async () => {
    setIngestBusy(true);
    setIngestError(null);
    setIngestNotice(null);
    try {
      const result = await ingestPastedDocument({
        data: { title: ingestTitle.trim() || "Pasted document", body: ingestBody },
      });
      if (result && "corpusId" in result && typeof result.corpusId === "string") {
        setCorpus(result.corpusId);
      }
      setIngestBody("");
      const next = await refresh();
      await refreshSuggestions(
        "corpusId" in result && typeof result.corpusId === "string" ? result.corpusId : corpus,
      );
      if (snapshot.embeddingVia && next.pendingEmbeddings > 0) await runIndexLoop();
    } catch (err) {
      setIngestError(err instanceof Error ? err.message : "Ingest failed");
    } finally {
      setIngestBusy(false);
    }
  };

  const sendFeedback = async (id: string, q: string, outcome: GraphOutcome, correction?: string) => {
    try {
      const graph = await submitGraphFeedback({ data: { question: q, outcome, correction, corpusId: messages.find(m => m.id === id)?.corpusId ?? "seed-lab" } });
      setMessages((all) => all.map((m) => (m.id === id ? { ...m, feedback: outcome } : m)));
      setSnapshot((s) => ({ ...s, graph }));
    } catch {
      // keep the UI usable if the sidecar write fails
    }
  };

  const healthLabel = useMemo(() => {
    if (indexing) return "Indexing…";
    if (!denseAvailable) return hasKey ? "Ready" : "Extractive";
    if (snapshot.generationVia === "xai") return "Ready";
    if (!hasKey) return "Extractive";
    if (staleCount) return `${staleCount} stale`;
    return "Ready";
  }, [denseAvailable, hasKey, indexing, snapshot.generationVia, staleCount]);

  const sourcePanel = (<div data-tour="tour-corpus"><CorpusPanel
            snapshot={snapshot}
            corpus={corpus}
            onCorpus={setCorpus}
            ingestUrl={ingestUrl}
            ingestBody={ingestBody}
            ingestTitle={ingestTitle}
            ingestBusy={ingestBusy}
            ingestError={ingestError}
            ingestNotice={ingestNotice}
            indexing={indexing}
            indexStop={indexStop}
            pending={snapshot.pendingEmbeddings}
            customSources={posture.customSources}
            onUrl={setIngestUrl}
            onBody={setIngestBody}
            onTitle={setIngestTitle}
            onIngestUrl={ingestRemote}
            onIngestPaste={ingestPaste}
            onRemove={async (id) => {
              await removeDocument({ data: { id } });
              await refresh();
            }}
          /></div>);
  const auditPanel = (<AuditPanel
            snapshot={snapshot}
            last={messages.filter((m) => m.role === "assistant").at(-1)}
            evalReport={evalReport}
            evalBusy={evalBusy}
            evalError={evalError}
            onRunEval={() => void runEval()}
            canEval={hasKey}
            view={view}
            onTour={() => setTourOpen(true)}
          />);

  return (
    <div className="ir-app flex h-dvh flex-col overflow-hidden bg-bg text-fg">
      <header className="ir-header">
        <a href="/" className="ir-brand" data-tour="tour-brand" aria-label="IntelliRAG home">
          <LogoMark className="size-7 shrink-0" />
          <Wordmark className="hidden sm:inline" />
        </a>
        <button
          type="button"
          onClick={() => setSearchOpen(true)}
          aria-label="Search code and docs (Ctrl+K)"
          className="ir-searchbar"
        >
          <Search className="size-4 shrink-0" aria-hidden />
          <span className="truncate">Search code and docs</span>
          <kbd aria-hidden>⌘K</kbd>
        </button>
        <div className="flex items-center justify-end gap-1">
          <nav aria-label="Panels" className="ir-hnav hidden sm:inline-flex">
            <button type="button" className="ir-htab" data-tour="tour-sources" aria-expanded={corpusOpen} onClick={() => setCorpusOpen(!corpusOpen)}>Sources</button>
            <button type="button" className="ir-htab" data-tour="tour-evidence" aria-expanded={auditOpen} onClick={() => setAuditOpen(!auditOpen)}>Evidence</button>
          </nav>
          <MoreMenu
            tour="tour-view"
            items={[
              { kind: "button", label: "Sources", onSelect: () => setCorpusOpen(true), className: "sm:hidden" },
              { kind: "button", label: "Evidence", onSelect: () => setAuditOpen(true), className: "sm:hidden" },
              { kind: "button", label: "Knowledge graph", onSelect: () => setGraphOpen(true) },
              { kind: "button", label: "What it has learned", onSelect: () => setMemoryOpen(true) },
              {
                kind: "button",
                label: view === "lab" ? "Switch to Reading" : "Switch to Lab",
                hint: view === "lab" ? "Plain answers" : "Scores and traces",
                onSelect: () => {
                  const next = view === "lab" ? "reading" : "lab";
                  setView(next);
                  window.localStorage.setItem(VIEW_MODE_STORAGE, next);
                },
              },
              { kind: "separator" },
              { kind: "link", label: "Find an issue to fix", href: "/issues" },
              { kind: "link", label: "Watch the demo", href: "/walkthrough" },
              { kind: "button", label: "Take the tour", onSelect: () => setTourOpen(true) },
              { kind: "link", label: "How it's built", href: "/architecture.html" },
            ]}
          />
          <button
            type="button"
            data-tour="tour-settings"
            onClick={() => setSettingsOpen(true)}
            aria-label="Settings and API key"
            className="ir-iconbtn"
          >
            <KeyRound className="size-4" aria-hidden />
          </button>
        </div>
      </header>

      <SearchPalette open={searchOpen} onClose={() => { setSearchOpen(false); setSearchSeed(""); }} corpus={corpus} initialQuery={searchSeed} />
      <DemoBanner posture={posture} />

      {!hasKey && !demo && (
        <div className="border-b border-border bg-raised px-4 py-3 md:px-6">
          <div className="mx-auto flex max-w-6xl flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-fg">
              Try cited answers without an API key. Bring a source or start with a runbook below.
            </p>
            <Button size="sm" variant="ghost" onClick={() => setSettingsOpen(true)}>
              Add API key
            </Button>
          </div>
        </div>
      )}

      <div className="grid min-h-0 w-full flex-1 grid-cols-1 lg:grid-cols-[auto_minmax(0,1fr)_auto]">
        {corpusOpen && desktop && <aside aria-label="Source management" className="hidden w-[300px] overflow-y-auto border-r border-border bg-surface/60 lg:col-start-1 lg:row-start-1 lg:block">{sourcePanel}</aside>}
        <main className="flex min-h-0 min-w-0 flex-col lg:col-start-2 lg:row-start-1">
          <div ref={threadRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-4 md:px-6">
            {messages.length === 0 ? (
              <WelcomeOnboarding
                view={view}
                onSources={() => setCorpusOpen(true)}
                onGraph={() => setGraphOpen(true)}
                hasKey={hasKey}
                onAsk={(q) => void ask(q)}
                onTour={() => setTourOpen(true)}
                onRepositoryDemo={() => void runRepositoryDemo()}
                onEvidence={() => { setAuditOpen(true); void runRepositoryDemo(); }}
                onLab={() => { setView("lab"); window.localStorage.setItem(VIEW_MODE_STORAGE, "lab"); void runRepositoryDemo(); }}
                importing={ingestBusy}
                importError={ingestError}
                suggestions={suggestions}
                customSources={posture.customSources}
              />
            ) : (
              <div className="mx-auto flex max-w-4xl flex-col gap-6">
                {messages.map((m, i) => (
                  <div key={m.id} data-turn={m.id} className="ir-turn">
                  <Turn
                    message={m}
                    view={view}
                    onFeedback={(outcome, correction) => {
                      if (m.asked) void sendFeedback(m.id, m.asked, outcome, correction);
                    }}
                    onPicked={(id, chunkId) => setMessages((all) => all.map((x) => (x.id === id ? { ...x, picked: [...new Set([...(x.picked ?? []), chunkId])] } : x)))}
                    coach={
                      coachOpen &&
                      !busy &&
                      m.role === "assistant" &&
                      m.coverage &&
                      i === messages.findIndex((x) => x.role === "assistant" && x.coverage) ? (
                        <FirstRunCoach kind={m.answerKind === "source_excerpts" ? "excerpts" : m.coverage} onDismiss={dismissCoach} />
                      ) : null
                    }
                  />
                  </div>
                ))}
                {!busy && followUps.length > 0 && (
                  <SuggestedQuestions
                    suggestions={suggestions
                      .filter((s) => followUps.includes(s.question))
                      .slice(0, 3)}
                    onAsk={(q) => void ask(q)}
                    title="Suggested next questions"
                    hint="Most asked and predicted for this document. You can also type a different question below."
                  />
                )}
              </div>
            )}
          {view === "lab" && snapshot.graph && (
            <div className="mx-auto mt-5 max-w-5xl">
              <KnowledgeGraph
                nodes={snapshot.graph.nodes}
                links={snapshot.graph.links}
                learning={snapshot.graph.learning}
                nodeCount={snapshot.graph.nodeCount}
                edgeCount={snapshot.graph.edgeCount}
                cacheCount={snapshot.graph.cacheCount}
                preferred={snapshot.graph.preferred}
                durable={snapshot.storage.durable}
              />
            </div>
          )}
          </div>
        </main>
        {auditOpen && desktop && <aside aria-label="Retrieval diagnostics" className="hidden w-[360px] overflow-y-auto border-l border-border bg-surface/60 lg:col-start-3 lg:row-start-1 lg:block xl:w-[400px]">{auditPanel}</aside>}
      </div>

      <footer className="relative z-20 shrink-0 border-t border-border bg-bg px-4 py-3 md:px-6">
        <form
          className="ir-composer mx-auto max-w-4xl rounded-xl border border-border bg-surface p-2.5 shadow-[0_12px_40px_-16px_rgba(0,0,0,0.8)]"
          data-tour="tour-composer"
          onSubmit={(e) => {
            e.preventDefault();
            void ask();
          }}
        >
          <label htmlFor="ir-question" className="block px-3 pt-1 text-sm font-semibold tracking-[-0.01em] text-fg">
            Ask about your documents
          </label>
          <div className="flex items-end gap-2">
          <textarea
            ref={taRef}
            id="ir-question"
            aria-label="Ask a question about your documents"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void ask();
              }
            }}
            rows={1}
            maxLength={4000}
            placeholder="Type your question…"
            className="max-h-36 min-h-12 flex-1 resize-none bg-transparent px-3 py-2.5 text-[17px] text-fg outline-none placeholder:text-subtle"
          />
          <Button type="submit" disabled={busy || !question.trim()} className="ir-composer-go">
            {busy ? <LoaderCircle className="size-4 animate-spin" /> : <ArrowUp className="size-4" />}
            <span>Ask</span>
          </Button>
          </div>
        </form>
        <p className="mx-auto mt-2 flex max-w-3xl flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center text-xs text-subtle">
          <span>
            {historyFrom(messages, corpus, topicFrom).length
              ? "Follow-ups use this topic’s earlier questions."
              : "Enter to ask. Shift+Enter for a new line."}
          </span>
          {historyFrom(messages, corpus, topicFrom).length > 0 && (
            <button type="button" className="underline underline-offset-2 hover:text-fg" onClick={() => setTopicFrom(messages.length)}>
              New topic
            </button>
          )}
        </p>
      </footer>

      {settingsOpen && (
        <Modal title="Settings" onClose={() => setSettingsOpen(false)}>
          <div className="rounded-md border border-border bg-raised px-3 py-3">
            <p className="text-sm font-medium text-fg">Two models, two jobs</p>
            <p className="mt-2 text-xs leading-relaxed text-muted">
              Retrieval compares vectors. Every document chunk and every question must be
              embedded with <span className="font-mono text-fg">{snapshot.embeddingModel}</span>,
              same model, same 768 dimensions, same prefixes. Gemini 3.7 Flash never enters that
              vector space; it only writes the answer. Dense retrieval needs durable Postgres
              (`DATABASE_URL` / Neon in production). Scores in Lab are raw cosine / BM25 / RRF /
              calibrated mix. not confidence and not a cross-encoder.
            </p>
            {snapshot.storage?.warning && (
              <p className="mt-2 text-xs leading-relaxed text-warn">{snapshot.storage.warning}</p>
            )}
          </div>

          <div className="mt-4 flex flex-wrap gap-2 text-xs">
            <span className={cn("ir-status", indexing && "is-busy")} title="Answer mode">
              <i aria-hidden />
              {healthLabel}
            </span>
            <span className="rounded-full border border-border px-3 py-1 text-muted">
              Embed {snapshot.embeddingVia === "google" ? "Google AI" : snapshot.embeddingVia === "openrouter" ? "OpenRouter → Gemini" : "unset"}
            </span>
            <span className="rounded-full border border-border px-3 py-1 text-muted">
              Answer {snapshot.generationVia === "openrouter" ? "OpenRouter → 3.7 Flash" : snapshot.generationVia === "google" ? "Google AI → 3.7 Flash" : snapshot.generationVia === "xai" ? "Grok 4.5" : snapshot.generationVia === "ollama" ? "Local Llama 3" : "extractive (no LLM key)"}
            </span>
          </div>
          {snapshot.xaiFromEnv && (
            <p className="mt-3 text-xs leading-relaxed text-good">
              Grok 4.5 is configured on the server for cited answers when no Gemini/OpenRouter key is set. Embeddings still need Gemini or OpenRouter for dense retrieval.
            </p>
          )}

          {!posture.visitorKeys ? (
            <div className="mt-5 rounded-md border border-border bg-raised px-3 py-3">
              <p className="text-sm font-medium text-fg">Model keys are turned off by the operator</p>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                The operator of this host has switched off visitor keys. Answers here use cited
                extracts from the sources.
              </p>
            </div>
          ) : (<>
          <label className="mt-5 block text-sm text-muted">OpenRouter key</label>
          {snapshot.openRouterFromEnv ? (
            <p className="mt-2 text-sm text-good">Configured on the server. Not shown here, not in the browser.</p>
          ) : (
            <>
              <input
                type="password"
                value={openrouterDraft}
                onChange={(e) => setOpenrouterDraft(e.target.value)}
                placeholder="sk-or-v1-…"
                autoComplete="off"
                className="mt-2 h-11 w-full rounded-md border border-border bg-raised px-3 text-fg outline-none focus:ring-2 focus:ring-primary/40"
              />
              <div className="mt-2 flex items-center justify-between gap-2">
                <p className="text-xs leading-relaxed text-muted">
                  {snapshot.hasOpenRouterKey
                    ? "Kept in an HttpOnly cookie in this browser. The server does not store it. Routes to google/gemini-3.7-flash and google/gemini-embedding-2."
                    : "Saved as an HttpOnly cookie in this browser, never in page JavaScript. The server sees it only on requests that call the provider. Use this for budget-capped Gemini calls."}
                </p>
                {snapshot.hasOpenRouterKey && !snapshot.openRouterFromEnv && (
                  <Button variant="ghost" size="sm" disabled={keyBusy} onClick={() => void clearKeys("openrouter")}>
                    Clear
                  </Button>
                )}
              </div>
            </>
          )}

          <label className="mt-5 block text-sm text-muted">Gemini API key (optional)</label>
          {snapshot.geminiFromEnv ? (
            <p className="mt-2 text-sm text-good">Configured on the server. Preferred for embeddings.</p>
          ) : (
            <>
              <input
                type="password"
                value={geminiDraft}
                onChange={(e) => setGeminiDraft(e.target.value)}
                placeholder="AIza…"
                autoComplete="off"
                className="mt-2 h-11 w-full rounded-md border border-border bg-raised px-3 text-fg outline-none focus:ring-2 focus:ring-primary/40"
              />
              <div className="mt-2 flex items-center justify-between gap-2">
                <p className="text-xs leading-relaxed text-muted">
                  {snapshot.hasGeminiKey
                    ? "Held in server memory. Wins for embeddings so index and query stay in Google’s native vector space."
                    : "If set, embeddings go through Google’s API. OpenRouter still answers with 3.7 Flash."}
                </p>
                {snapshot.hasGeminiKey && !snapshot.geminiFromEnv && (
                  <Button variant="ghost" size="sm" disabled={keyBusy} onClick={() => void clearKeys("gemini")}>
                    Clear
                  </Button>
                )}
              </div>
            </>
          )}

          </>)}
          {keyError && <p className="mt-3 text-xs text-bad">{keyError}</p>}

          {view !== "lab" ? (
            <p className="mt-5 text-xs leading-relaxed text-subtle">
              Retrieval mode and the number of passages live in Lab. Reading uses hybrid search with
              five passages.
            </p>
          ) : (<>
          <label className="mt-5 block text-sm text-muted">Retrieval</label>
          <select
            value={mode}
            onChange={(e) => {
              const next = e.target.value as RetrievalMode;
              setMode(next);
              window.localStorage.setItem(RETRIEVAL_MODE_STORAGE, next);
            }}
            className="mt-2 h-11 w-full rounded-md border border-border bg-raised px-3 text-fg"
          >
            <option value="hybrid">Hybrid (dense + BM25)</option>
            <option value="dense">Dense only</option>
            <option value="keyword">Keyword only</option>
          </select>
          <label className="mt-5 block text-sm text-muted">Sources to retrieve</label>
          <input
            type="number"
            min={3}
            max={12}
            value={topK}
            onChange={(e) => {
              const n = Number(e.target.value);
              setTopK(n);
              window.localStorage.setItem(TOP_K_STORAGE, String(n));
            }}
            className="mt-2 h-11 w-full rounded-md border border-border bg-raised px-3 text-fg"
          />
          </>)}
          <div className="mt-6 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setSettingsOpen(false)}>
              Close
            </Button>
            {posture.visitorKeys && (
              <Button
                disabled={keyBusy || (!geminiDraft.trim() && !openrouterDraft.trim())}
                onClick={() => void saveKeys()}
              >
                {keyBusy ? "Saving…" : "Save key"}
              </Button>
            )}
          </div>
        </Modal>
      )}

      {corpusOpen && !desktop && <div className="lg:hidden"><Modal title="Sources" onClose={() => setCorpusOpen(false)}>{sourcePanel}</Modal></div>}
      {auditOpen && !desktop && <div className="lg:hidden"><Modal title="Evidence" onClose={() => setAuditOpen(false)}>{auditPanel}</Modal></div>}
      {graphOpen && !snapshot.graph && (
        <Modal title="Knowledge graph" onClose={() => setGraphOpen(false)}>
          <p className="text-sm text-muted">The graph is still loading. It appears here as soon as the sources are indexed.</p>
        </Modal>
      )}
      {graphOpen && snapshot.graph && (
        <Modal title="Knowledge graph" onClose={() => setGraphOpen(false)}>
          <p className="mb-4 max-w-2xl text-sm text-muted">Every document, section and shared term, linked. Sources that answered rated questions glow; click a node to see what it connects.</p>
          <KnowledgeGraph
            nodes={snapshot.graph.nodes}
            links={snapshot.graph.links}
            learning={snapshot.graph.learning}
            nodeCount={snapshot.graph.nodeCount}
            edgeCount={snapshot.graph.edgeCount}
            cacheCount={snapshot.graph.cacheCount}
            preferred={snapshot.graph.preferred}
            durable={snapshot.storage.durable}
          />
        </Modal>
      )}
      {memoryOpen && (
        <Modal title="What this source has learned" onClose={() => setMemoryOpen(false)}>
          {corpus === ALL_CORPORA ? <p className="text-sm text-muted">Pick one source to see what it has learned.</p> : <MemoryPanel corpusId={corpus} />}
        </Modal>
      )}
      <ProductTour open={tourOpen} onClose={() => setTourOpen(false)} />
    </div>
  );
}

export function Turn({
  message,
  view,
  coach,
  onFeedback,
  onPicked,
}: {
  message: Message;
  view: ConsoleView;
  coach?: ReactNode;
  onFeedback?: (outcome: GraphOutcome, correction?: string) => void;
  onPicked: (messageId: string, chunkId: string) => void;
}) {
  const [copied, setCopied] = useState(false);
  if (message.role === "user") {
    return (
      <h2 className="ir-question ir-rise">{message.text}</h2>
    );
  }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message.text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore
    }
  };
  return (
    <article className="ir-answer-block ir-rise [animation-delay:60ms]">
      {view === "lab" && message.intent && <IntentLine plan={message.intent} />}
      {(message.coverage || message.cacheHit) && !message.stage && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          {message.coverage ? <CoverageChip kind={message.answerKind === "source_excerpts" ? "excerpts" : message.coverage} /> : null}
          {message.cacheHit && <span className="ir-chip text-good">Reused a reviewed answer</span>}
        </div>
      )}
      {message.stage && (
        <StageStepper
          stage={message.stage}
          hasSources={Boolean(message.chunks)}
          hasText={message.text.length > 0}
        />
      )}
      {message.error && (
        <p className="text-sm text-bad">{message.error}</p>
      )}
      {message.text && message.text.includes(PASSAGES_DIVIDER) && (() => {
        const [quoted, passages] = message.text.split(PASSAGES_DIVIDER);
        return (
          <div>
            <div
              className="ir-answer text-[16px] leading-[1.7] text-fg [&_a.cite-chip]:mx-0.5 [&_a.cite-chip]:rounded-sm [&_a.cite-chip]:bg-raised [&_a.cite-chip]:px-1.5 [&_a.cite-chip]:py-0.5 [&_a.cite-chip]:text-xs [&_a.cite-chip]:text-primary [&_code]:rounded-xs [&_code]:bg-raised [&_code]:px-1"
              dangerouslySetInnerHTML={{ __html: formatAnswerHtml(quoted ?? "", message.citations ?? [], message.id) }}
            />
            <details className="group mt-4 rounded-md border border-border bg-surface">
              <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between px-3 text-sm text-muted hover:text-fg">
                Full passages, verbatim <span className="text-xs text-subtle group-open:hidden">show</span><span className="hidden text-xs text-subtle group-open:inline">hide</span>
              </summary>
              <div className="max-h-[420px] overflow-y-auto border-t border-border px-3 py-3 font-mono text-[12.5px] leading-relaxed text-muted" dangerouslySetInnerHTML={{ __html: formatSourceExcerptsHtml((passages ?? "").split(/\n\[Source \d+\]\n*/).filter((t) => t.trim()).map((text, i) => ({ text, title: message.citations?.[i]?.title ?? `Source ${i + 1}` })), message.id).replace(/^<p>Relevant source excerpts<\/p><br>/, "").replace(/<br><br><p>These are retrieved passages[\s\S]*$/, "") }} />
            </details>
          </div>
        );
      })()}
      {message.text && !message.text.includes(PASSAGES_DIVIDER) && (
        <div
          className="ir-answer text-[16px] leading-[1.7] text-fg [&_a.cite-chip]:mx-0.5 [&_a.cite-chip]:rounded-sm [&_a.cite-chip]:bg-raised [&_a.cite-chip]:px-1.5 [&_a.cite-chip]:py-0.5 [&_a.cite-chip]:text-xs [&_a.cite-chip]:text-primary [&_code]:rounded-xs [&_code]:bg-raised [&_code]:px-1"
          dangerouslySetInnerHTML={{ __html: message.answerKind === "source_excerpts" && message.chunks && /^Relevant source excerpts/.test(message.text) ? formatSourceExcerptsHtml(message.chunks, message.id) : formatAnswerHtml(message.text, message.citations ?? [], message.id) }}
        />
      )}
      {coach ? <div className="mt-4">{coach}</div> : null}
      {view === "lab" && message.latencies && (
        <div className="mt-4">
          <LatencyWaterfall latencies={message.latencies} />
        </div>
      )}
      {view === "lab" && !message.stage && !message.error && message.chunks && message.chunks.length > 0 && (
        <ContextCoverageLine coverage={message.contextCoverage} />
      )}
      {view === "lab" && message.candidates && message.candidates.length > 0 ? (
        <SourceInspector
          onPick={message.asked ? async (c) => {
            onPicked(message.id, c.chunkId);
            try { await submitSourcePick({ data: { question: message.asked!, corpusId: message.corpusId ?? "seed-lab", chunkId: c.chunkId, text: c.text } }); } catch { /* the mark stays local */ }
          } : undefined}
          picked={new Set(message.picked ?? [])}
          candidates={message.candidates}
          packed={message.chunks ?? []}
          citationScope={message.id}
          contextTokens={message.contextTokens ?? 0}
          dense={message.dense}
          evidence={message.evidence}
          scoreSemantics={message.scoreSemantics}
          actualMode={message.actualMode}
          corpusId={message.corpusId}
          evidenceGate={message.evidenceGate}
        />
      ) : (
        message.chunks && message.chunks.length > 0 && <PackedSources chunks={message.chunks} citationScope={message.id} />
      )}
      {message.text && !message.stage && !message.error && (
        <div className="ir-actions">
          <button type="button" onClick={() => void copy()} className="ir-action">
            <Copy className="size-3.5" aria-hidden />
            {copied ? "Copied" : "Copy"}
          </button>
          {onFeedback && (
            <AnswerFeedback question={message.asked ?? ""} selected={message.feedback} onSubmit={onFeedback} />
          )}
        </div>
      )}
    </article>
  );
}

function CorpusPanel(props: {
  snapshot: Snapshot;
  corpus: string;
  onCorpus: (id: string) => void;
  ingestUrl: string;
  ingestBody: string;
  ingestTitle: string;
  ingestBusy: boolean;
  ingestError: string | null;
  ingestNotice: string | null;
  indexing: boolean;
  indexStop: { message: string; remaining: number } | null;
  pending: number;
  customSources: boolean;
  onUrl: (v: string) => void;
  onBody: (v: string) => void;
  onTitle: (v: string) => void;
  onIngestUrl: () => void;
  onIngestPaste: () => void;
  onRemove: (id: string) => void;
}) {
  return (
    <div className="flex h-full flex-col gap-5 overflow-y-auto p-4">
      <div>
        <p className="text-sm font-medium text-muted">Corpus</p>
        <p className="mt-1 text-xs text-subtle">
          {props.indexing
            ? `Embedding ${props.pending} remaining chunks`
            : `${props.snapshot.documents.length} documents${
                props.snapshot.storage?.denseAvailable === false ? ", keyword index" : ""
              }`}
        </p>
        {!props.indexing && props.indexStop && (
          <p className="mt-1 text-xs text-bad" data-testid="index-stop">
            {props.indexStop.message} {props.indexStop.remaining} chunks still pending.
          </p>
        )}
        <label className="mt-3 block text-xs text-muted">
          Active corpus
          <select
            value={props.corpus}
            onChange={(e) => props.onCorpus(e.target.value)}
            className="mt-1 h-10 w-full rounded-md border border-border bg-raised px-2 text-sm text-fg outline-none"
          >
            <option value={SEED_CORPUS_ID}>{corpusLabel(SEED_CORPUS_ID)}</option>
            {props.corpus !== SEED_CORPUS_ID && props.corpus !== ALL_CORPORA && !(props.snapshot.corpora ?? []).some(c => c.id === props.corpus) && (
              <option value={props.corpus}>Source unavailable, import again</option>
            )}
            {(props.snapshot.corpora ?? [])
              .filter((c) => c.id !== SEED_CORPUS_ID)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label} ({c.documentCount})
                </option>
              ))}
            <option value={ALL_CORPORA}>All corpora (advanced)</option>
          </select>
        </label>
        <p className="mt-2 text-xs leading-relaxed text-subtle">
          Lab questions search the seed corpus unless you switch to an imported repo. All-corpora is never the default.
        </p>
        {props.snapshot.storage?.warning && (
          <p className="mt-2 text-xs leading-relaxed text-subtle">{props.snapshot.storage.warning}</p>
        )}
      </div>
      <ul className="space-y-2">
        {props.snapshot.documents
          .filter((doc) => props.corpus === ALL_CORPORA || doc.corpusId === props.corpus)
          .map((doc) => (
          <DocRow
            key={doc.id}
            doc={doc}
            denseAvailable={props.snapshot.storage?.denseAvailable !== false}
            onRemove={props.customSources ? props.onRemove : undefined}
          />
        ))}
      </ul>
      {!props.customSources ? (
        <div className="rounded-lg border border-dashed border-border p-3">
          <p className="flex items-center gap-2 text-sm font-medium text-fg">
            <Lock className="size-3.5 text-muted" /> Importing is off on this demo
          </p>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            Storage here does not survive restarts, so we don&rsquo;t pretend to keep your
            documents. Ask the pinned sources above.
          </p>
        </div>
      ) : (
      <div className="rounded-lg border border-border bg-surface p-3">
        <p className="flex items-center gap-2 text-sm font-medium">
          <Plus className="size-4" /> Ingest
        </p>
        <input
          value={props.ingestUrl}
          onChange={(e) => props.onUrl(e.target.value)}
          placeholder="GitHub repo, blob, or markdown URL"
          className="mt-3 h-11 w-full rounded-md border border-border bg-raised px-3 text-sm text-fg outline-none"
        />
        <Button
          className="mt-2 w-full"
          variant="ghost"
          size="sm"
          disabled={props.ingestBusy || !props.ingestUrl.trim()}
          onClick={props.onIngestUrl}
        >
          Fetch & index
        </Button>
        <input
          value={props.ingestTitle}
          onChange={(e) => props.onTitle(e.target.value)}
          placeholder="Title"
          className="mt-4 h-11 w-full rounded-md border border-border bg-raised px-3 text-sm text-fg outline-none"
        />
        <textarea
          value={props.ingestBody}
          onChange={(e) => props.onBody(e.target.value)}
          placeholder="Paste markdown…"
          rows={5}
          className="mt-2 w-full rounded-md border border-border bg-raised px-3 py-2 text-sm text-fg outline-none"
        />
        <Button
          className="mt-2 w-full"
          variant="subtle"
          size="sm"
          disabled={props.ingestBusy || props.ingestBody.trim().length < 40}
          onClick={props.onIngestPaste}
        >
          Chunk & store
        </Button>
        {props.ingestError && <p className="mt-2 text-xs text-bad">{props.ingestError}</p>}
        {props.ingestNotice && <p role="status" className="mt-2 text-xs text-warn">{props.ingestNotice}</p>}
      </div>
      )}
    </div>
  );
}

function DocRow({
  doc,
  denseAvailable,
  onRemove,
}: {
  doc: DocumentHealth;
  denseAvailable: boolean;
  onRemove?: (id: string) => void;
}) {
  const stale = visibleStaleReasons(doc.staleReasons, denseAvailable);
  return (
    <li className="rounded-md border border-border bg-surface p-3">
      <div className="flex items-start justify-between gap-2">
        <Link
          to="/sources/$slug"
          params={{ slug: doc.slug }}
          search={{}}
          className="text-sm font-medium leading-snug text-fg hover:underline"
        >
          {doc.title}
        </Link>
        {onRemove && doc.sourceType !== "seed" && doc.corpusId !== REPO_DEMO_CORPUS && (
          <button
            type="button"
            aria-label={`Remove ${doc.title}`}
            className="text-subtle hover:text-fg"
            onClick={() => onRemove(doc.id)}
          >
            <X className="size-4" />
          </button>
        )}
      </div>
      <p className="mt-1 break-all font-mono text-xs tabular-nums text-subtle">
        {denseAvailable
          ? `v${doc.version}, ${doc.embeddedCount}/${doc.chunkCount} embedded`
          : `v${doc.version}, ${doc.chunkCount} chunks, keyword`}
        {doc.corpusId ? `, ${doc.corpusId.replace(/^github:/, "").replace(/@([0-9a-f]{7})[0-9a-f]+$/, "@$1")}` : ""}
      </p>
      {stale.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {stale.map((r) => (
            <span key={r} className="rounded-full bg-raised px-2 py-0.5 text-xs text-warn">
              {STALE_LABEL[r]}
            </span>
          ))}
        </div>
      )}
    </li>
  );
}

function AuditPanel({
  snapshot,
  last,
  evalReport,
  evalBusy,
  evalError,
  onRunEval,
  canEval,
  view,
  onTour,
}: {
  snapshot: Snapshot;
  last?: Message;
  evalReport: Snapshot["lastEval"];
  evalBusy: boolean;
  evalError: string | null;
  onRunEval: () => void;
  canEval: boolean;
  view: ConsoleView;
  onTour: () => void;
}) {
  const metricKeys = [
    "retrieval_mrr",
    "retrieval_recall",
    "retrieval_precision",
    "context_precision",
    "context_recall",
    "faithfulness",
    "citation_precision",
    "hallucination_rate",
    "answer_relevancy",
    "adversarial_pass_rate",
  ] as const;
  return (
    <div className="flex h-full flex-col gap-6 overflow-y-auto p-4">
      {!last && <RunPreview onTour={onTour} />}
      {last?.graphTrace && <details className="rounded-md border border-border bg-raised p-3 text-xs">
        <summary className="min-h-11 cursor-pointer text-primary">Graph consulted, {last.graphTrace.cache === "hit" ? "cached answer, no model call" : `${last.graphTrace.slugs.length} source suggestions`}, {formatMs(last.graphTrace.durationMs)}</summary>
        {last.graphTrace.vector && <div className="mt-3 space-y-2 border-y border-border py-3">
          <p className="text-primary">Dense vector graph: {last.graphTrace.vector.route === "graph" ? "candidate-only retrieval" : "full-index fallback"}</p>
          <p className="text-muted">{last.graphTrace.vector.compared} resident vectors compared, {last.graphTrace.vector.fetched} chunks fetched, {last.graphTrace.vector.reason}</p>
          <p className="text-muted">Weighted Dijkstra. Edge cost = max(0.001, 1 - cosine similarity). Lower total path cost gives a bounded rerank boost, never permission to invent an answer.</p>
          <VectorPaths trace={last.graphTrace.vector} />
          <ol className="space-y-2">{last.graphTrace.vector.paths.map(p => <li key={p.id} className="break-words font-mono">{p.path.join(" → ")}, cost {p.cost.toFixed(3)}, query cosine {p.similarity.toFixed(3)}</li>)}</ol>
          <p className="text-subtle">{last.graphTrace.vector.model}, {last.graphTrace.vector.dimension} dimensions. Related questions retrieve fresh evidence; they do not reuse a cached answer.</p>
        </div>}
        <p className="mt-2 text-muted">Cache: {last.graphTrace.cache}. Graph suggestions guide ranking; cited passages determine what the answer can claim.</p>
        <ul className="mt-3 space-y-2">{last.graphTrace.nodes.map(n => <li key={n.id} className="break-words">{n.label}, {n.kind}{n.slug && <a className="ml-2 text-primary underline" href={`/sources/${encodeURIComponent(n.slug)}`}>source</a>}</li>)}</ul>
        <p className="mt-3 text-muted">{last.graphTrace.links.length} connections traversed. {last.graphTrace.cache === "hit" ? "Embedding and generation skipped for this exact question and settings." : "No reusable answer found; vector graph routing or full source retrieval ran next."}</p>
      </details>}
      {view === "lab" && <div data-tour="tour-feedback" className="rounded-md border border-border bg-raised p-3">
        <p className="text-sm font-medium text-muted">Rating answers</p>
        <p className="mt-1 text-xs leading-relaxed text-subtle">
          Mark an answer Useful, Not helpful or Suggest a fix. Useful answers rank their source higher next time; a fix removes that boost.
        </p>
      </div>}
      {view === "lab" && last?.latencies && <LatencyWaterfall latencies={last.latencies} />}
      {view === "reading" && last?.latencies && (
        <p className="font-mono text-xs tabular-nums text-subtle">
          {Object.entries(last.latencies)
            .map(([k, v]) => `${k} ${formatMs(v)}`)
            .join(", ")}
        </p>
      )}
      {view === "lab" && <div>
        <p className="text-sm font-medium text-muted">RAG evaluation</p>
        <p className="mt-1 text-xs leading-relaxed text-subtle">
          20 gold questions + 5 adversarial probes. Custom RAGAS-style rubric with deterministic retrieval checks; judge failures fail the run.
        </p>
        <Button
          className="mt-3 w-full"
          size="sm"
          disabled={evalBusy || !canEval}
          onClick={onRunEval}
        >
          {evalBusy ? "Running eval…" : "Run RAG evaluation"}
        </Button>
        {evalError && <p className="mt-2 text-xs text-bad">{evalError}</p>}
        {evalReport && (
          <div className="mt-3 rounded-md border border-border bg-surface p-3">
            <p
              className={cn(
                "text-sm font-medium",
                evalReport.verdict === "pass" ? "text-good" : "text-warn",
              )}
            >
              {evalReport.verdict === "pass" ? "Quality gate passed" : "Quality gate failed"}
            </p>
            <ul className="mt-2 space-y-1 font-mono text-xs tabular-nums text-fg">
              {metricKeys.map((key) => {
                const value = evalReport.metrics[key];
                const baseline =
                  evalReport.claimedBaseline[key as keyof typeof evalReport.claimedBaseline];
                return (
                  <li key={key} className="flex justify-between gap-2">
                    <span className="text-muted">{key.replaceAll("_", " ")}</span>
                    <span>
                      {typeof value === "number" ? value.toFixed(3) : ", "}
                      {typeof baseline === "number" ? (
                        <span className="text-subtle"> / {baseline.toFixed(3)}</span>
                      ) : null}
                    </span>
                  </li>
                );
              })}
            </ul>
            {evalReport.failures.length > 0 && (
              <ul className="mt-2 space-y-1 text-xs text-warn">
                {evalReport.failures.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>}
      {view === "lab" && <div>
        <p className="flex items-center gap-2 text-sm font-medium text-muted">
          <ShieldAlert className="size-3.5" />
          Staleness audit
        </p>
        <ul className="mt-3 space-y-3">
          {snapshot.audit.map((f: AuditFinding) => (
            <li key={f.id} className="rounded-md border border-border bg-surface p-3">
              <p className="text-xs font-medium text-warn">{f.severity}</p>
              <p className="mt-1 text-sm font-medium text-fg">{f.title}</p>
              <p className="mt-2 text-xs leading-relaxed text-muted">{f.original}</p>
              <p className="mt-2 text-xs leading-relaxed text-good">{f.liveFix}</p>
            </li>
          ))}
        </ul>
      </div>}
    </div>
  );
}

function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  // Exits are faster than entrances: the panel has already been understood.
  const [closing, setClosing] = useState(false);
  const close = useCallback(() => {
    if (closing) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return onClose();
    setClosing(true);
  }, [closing, onClose]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center p-0 sm:items-center sm:p-6" data-closing={closing}>
      <button type="button" className="ir-scrim absolute inset-0 bg-bg/70" aria-label="Close" onClick={close} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onAnimationEnd={(e) => {
          if (closing && e.target === e.currentTarget) onClose();
        }}
        className={cn("ir-sheet relative z-10 max-h-[88dvh] w-full overflow-y-auto rounded-t-xl border border-border bg-surface p-5 sm:rounded-xl", title === "Evidence" || title === "Knowledge graph" ? "max-w-6xl" : "max-w-lg")}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-xl tracking-[-0.02em]">{title}</h2>
          <button type="button" onClick={close} className="inline-flex size-11 items-center justify-center" aria-label="Close dialog">
            <X className="size-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
