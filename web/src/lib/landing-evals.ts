/**
 * The numbers behind the landing's evals section, computed from the eval runs
 * committed in eval/, question by question.
 *
 * Method (Miller, "Adding Error Bars to Evals", arXiv:2411.00640): each row
 * compares a baseline and IntelliRAG on the *same* questions, so the gain is
 * the mean of per-question differences, and its 95% interval is a paired
 * bootstrap over questions (2,000 resamples, fixed seed so the page is
 * reproducible). Each question is also counted as better, worse or the same,
 * because an average can hide a regression.
 *
 * scripts/landing-evals.ts writes the result to components/landing/evals-data.ts;
 * landing-evals.test.ts fails if the committed page data and the eval runs
 * disagree.
 */

export type Paired = {
  n: number;
  base: number;
  ours: number;
  /** Mean per-question difference (ours − base), same unit as the scores. */
  gain: number;
  /** 95% paired bootstrap interval on the gain. */
  ci: [number, number];
  better: number;
  worse: number;
  same: number;
};

/** Deterministic PRNG (mulberry32), so intervals don't change between builds. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const round = (x: number, d = 4) => Math.round(x * 10 ** d) / 10 ** d;

export function paired(base: number[], ours: number[], seed = 7, resamples = 2000): Paired {
  if (base.length !== ours.length || !base.length) throw new Error("paired: need equal, non-empty lists");
  const n = base.length;
  const d = base.map((b, i) => ours[i]! - b);
  const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
  const r = rng(seed);
  const means: number[] = [];
  for (let k = 0; k < resamples; k++) {
    let s = 0;
    for (let i = 0; i < n; i++) s += d[Math.floor(r() * n)]!;
    means.push(s / n);
  }
  means.sort((a, b) => a - b);
  const q = (p: number) => means[Math.min(means.length - 1, Math.floor(p * means.length))]!;
  const eps = 1e-9;
  return {
    n,
    base: round(mean(base)),
    ours: round(mean(ours)),
    gain: round(mean(d)),
    ci: [round(q(0.025)), round(q(0.975))],
    better: d.filter((x) => x > eps).length,
    worse: d.filter((x) => x < -eps).length,
    same: d.filter((x) => Math.abs(x) <= eps).length,
  };
}

/**
 * Wilson 95% interval for k successes in n. Used where the baseline can't
 * score at all (plain BM25 can't refuse), so a paired bootstrap of n ones
 * would print a meaningless [1, 1].
 */
export function wilson(k: number, n: number, z = 1.96): [number, number] {
  const p = k / n;
  const den = 1 + (z * z) / n;
  const mid = (p + (z * z) / (2 * n)) / den;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / den;
  return [round(Math.max(0, mid - half)), round(Math.min(1, mid + half))];
}

/** How each question moved, in order, for the per-question strip. */
export type Move = 1 | 0 | -1;
export const moves = (base: number[], ours: number[]): Move[] =>
  base.map((b, i) => (ours[i]! - b > 1e-9 ? 1 : ours[i]! - b < -1e-9 ? -1 : 0));

export type EvalRow = {
  id: string;
  metric: string;
  set: string;
  /** How it was kept honest: held-out split, no tuning on test, who wrote the questions. */
  method: string;
  baseLabel: string;
  oursLabel: string;
  /** "pct": scores are 0..1 shown as %, "ndcg": 0..1 shown ×100. */
  unit: "pct" | "ndcg";
  stats: Paired;
  /** "paired": bootstrap interval on the gain. "wilson": interval on IntelliRAG's rate alone. */
  interval: "paired" | "wilson";
  moves: Move[];
  /** Per-question labels for the strip's tooltips (issue id, question id). */
  items: string[];
  /** Enforced by CI on every push, with the floor the gain must clear. */
  gate: { floor: number; rule: string } | null;
  reproduce: string;
  source: string;
};

/** The committed eval runs the rows are computed from. */
export type EvalInputs = {
  issues: { issues: Array<{ id: string; rank: Record<string, number | null> }> };
  evidenceDistractors: { results: Array<{ id: string; answerable: boolean; bm25: { metrics: { evidenceRecall: number } }; intellirag: { metrics: { evidenceRecall: number } } }> };
  evidenceClean: EvalInputs["evidenceDistractors"] & { results: Array<{ intellirag: { gate?: { kind?: string }; ids?: string[] } }> };
  conversations: { results: Array<{ arm: string; conversation: string; turn: number; kind: string; answerable: boolean; complete: boolean }> };
  cosqa: { baseline: { ndcg10: number[] }; searchBar: { ndcg10: number[] } };
  refusals: Record<string, { results: Array<{ question: string; answerable: boolean; refused: boolean }> }>;
  links: { refusals: string; githubIssues: string; repoSupport: string; conversations: string; codeSearch: string };
};

const hit = (r: number | null | undefined, k: number) => (r != null && r <= k ? 1 : 0);

export function buildEvals(x: EvalInputs): EvalRow[] {
  const issues = x.issues.issues;
  const issueRow = (k: number, id: string, metric: string): EvalRow => {
    const base = issues.map((i) => hit(i.rank.before, k));
    const ours = issues.map((i) => hit(i.rank.retrieval, k));
    return {
      id,
      metric,
      set: `${issues.length} real GitHub issues from pytest, sphinx, scikit-learn and django (SWE-bench Lite)`,
      method:
        "The issue text exactly as reported. Each repo is indexed at its earliest issue's commit, so no fix is in the index. The code-link lift was tuned on sympy only; none of these issues were used.",
      baseLabel: "text match only",
      oursLabel: "with code links",
      unit: "pct",
      stats: paired(base, ours),
      interval: "paired",
      moves: moves(base, ours),
      items: issues.map((i) => i.id),
      gate: null,
      reproduce: "SWE_JSON=… npx tsx scripts/swe-loc-bench.ts",
      source: x.links.githubIssues,
    };
  };

  const evidenceRow = (runs: EvalInputs["evidenceDistractors"], id: string, metric: string, set: string): EvalRow => {
    const cases = runs.results.filter((r) => r.answerable);
    const base = cases.map((c) => c.bm25.metrics.evidenceRecall);
    const ours = cases.map((c) => c.intellirag.metrics.evidenceRecall);
    return {
      id,
      metric,
      set,
      method:
        "Required evidence: exact source lines each answer needs, annotated by the project. The questions were seen during development, so treat this as exploratory, not a blind test.",
      baseLabel: "plain BM25, same 1,400-token budget",
      oursLabel: "IntelliRAG",
      unit: "pct",
      stats: paired(base, ours),
      interval: "paired",
      moves: moves(base, ours),
      items: cases.map((c) => c.id),
      gate: null,
      reproduce: `npx tsx scripts/repo-support-eval.ts${id === "evidence-noise" ? " --distractors" : ""}`,
      source: x.links.repoSupport,
    };
  };

  const turns = (arm: string) =>
    x.conversations.results
      .filter((r) => r.arm === arm && r.kind === "follow-up")
      .sort((a, b) => (a.conversation + a.turn).localeCompare(b.conversation + b.turn));
  const turnOnly = turns("turn-only");
  const session = turns("session-intent");
  if (turnOnly.map((t) => t.conversation + t.turn).join() !== session.map((t) => t.conversation + t.turn).join())
    throw new Error("conversation arms are not over the same turns");

  const refusalCases = x.evidenceClean.results.filter((r) => !r.answerable);
  const refused = (r: (typeof refusalCases)[number]) =>
    (r.intellirag as { gate?: { kind?: string } }).gate?.kind === "insufficient" ? 1 : 0;

  const hard = Object.values(x.refusals).flatMap((s) => s.results).filter((r) => !r.answerable);
  const hardRefused = hard.map((r) => (r.refused ? 1 : 0));

  const q = x.cosqa;
  if (q.baseline.ndcg10.length !== q.searchBar.ndcg10.length) throw new Error("cosqa arms differ in length");

  return [
    issueRow(1, "issues-top1", "Right file ranked first"),
    issueRow(5, "issues-top5", "Right file in the top 5"),
    evidenceRow(x.evidenceDistractors, "evidence-noise", "Required evidence that reached the answer", "15 questions on the p-queue README, with 3 unrelated documents competing"),
    evidenceRow(x.evidenceClean, "evidence-clean", "Same, README alone", "the same 15 questions, nothing competing: a tie"),
    {
      id: "follow-ups",
      metric: "Follow-up questions with complete evidence",
      set: `${session.length} follow-up turns across 14 conversations ("what about…", "and the other one?")`,
      method: "Each turn is retrieved with the conversation's intent carried over, against the same turn retrieved alone.",
      baseLabel: "each turn on its own",
      oursLabel: "with session intent",
      unit: "pct",
      stats: paired(turnOnly.map((t) => (t.complete ? 1 : 0)), session.map((t) => (t.complete ? 1 : 0))),
      interval: "paired",
      moves: moves(turnOnly.map((t) => (t.complete ? 1 : 0)), session.map((t) => (t.complete ? 1 : 0))),
      items: session.map((t) => `${t.conversation}, turn ${t.turn}`),
      gate: { floor: 0, rule: "The build fails if session intent ever loses evidence to the turn-only baseline." },
      reproduce: "npx tsx scripts/conversation-eval.ts --check",
      source: x.links.conversations,
    },
    {
      id: "code-search",
      metric: "Code search, nDCG@10",
      set: `${q.searchBar.ndcg10.length} real web queries against 6,267 Python functions (CoSQA dev)`,
      method: "Lexical, no model. Learned associations come from CoSQA's training pairs only; dev queries are never seen.",
      baseLabel: "BM25",
      oursLabel: "IntelliRAG search bar",
      unit: "ndcg",
      stats: paired(q.baseline.ndcg10, q.searchBar.ndcg10),
      interval: "paired",
      moves: moves(q.baseline.ndcg10, q.searchBar.ndcg10),
      items: q.searchBar.ndcg10.map((_, i) => `dev query ${i + 1}`),
      gate: { floor: 0.02, rule: "The build fails if the search bar's lead over BM25 drops under 2 nDCG points." },
      reproduce: "COSQA_DIR=… npx tsx scripts/cosqa-bench.ts --check",
      source: x.links.codeSearch,
    },
    {
      id: "refusals-hard",
      metric: "Trick questions refused",
      set: `${hard.length} questions two READMEs can't answer, written with the READMEs' own words`,
      method: "Shared words make these look answerable. Of 24 answerable questions asked beside them, the gate wrongly refuses 4.",
      baseLabel: "plain BM25, which can't refuse",
      oursLabel: "evidence gate",
      unit: "pct",
      stats: { ...paired(hard.map(() => 0), hardRefused), ci: wilson(hardRefused.reduce((a: number, b) => a + b, 0), hard.length) },
      interval: "wilson",
      moves: moves(hard.map(() => 0), hardRefused),
      items: hard.map((r) => r.question),
      gate: { floor: 0, rule: "The build fails if any question the gate gets right today turns wrong." },
      reproduce: "npx tsx scripts/refusal-eval.ts --check",
      source: x.links.refusals,
    },
    {
      id: "refusals",
      metric: "Off-topic questions refused",
      set: `${refusalCases.length} questions the README can't answer, including a prompt injection`,
      method: "Plain retrieval always returns something to cite; the evidence gate has to find support or say no.",
      baseLabel: "plain BM25, which can't refuse",
      oursLabel: "evidence gate",
      unit: "pct",
      stats: {
        ...paired(refusalCases.map(() => 0), refusalCases.map(refused)),
        ci: wilson(refusalCases.map(refused).reduce((a: number, b) => a + b, 0), refusalCases.length),
      },
      interval: "wilson",
      moves: moves(refusalCases.map(() => 0), refusalCases.map(refused)),
      items: refusalCases.map((r) => r.id),
      gate: null,
      reproduce: "npx tsx scripts/repo-support-eval.ts",
      source: x.links.repoSupport,
    },
  ];
}
