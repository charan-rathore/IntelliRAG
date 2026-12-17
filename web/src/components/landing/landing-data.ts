/**
 * Every number on the landing page, in one place, with where it came from.
 * Nothing here is estimated: each figure is copied from a frozen run checked
 * into eval/ (or the paper the README cites). When a run changes, change it
 * here and in the README together.
 */

const REPO = "https://github.com/charan-rathore/IntelliRAG";
export const LINKS = {
  repo: REPO,
  repoSupport: `${REPO}/blob/main/eval/repo-support/README.md`,
  githubIssues: `${REPO}/blob/main/eval/github-issues/README.md`,
  codeSearch: `${REPO}/blob/main/eval/code-search/README.md`,
  conversations: `${REPO}/blob/main/eval/conversations/README.md`,
  ciQuality: `${REPO}/actions/workflows/web-quality.yml`,
  ciMcp: `${REPO}/actions/workflows/mcp.yml`,
  skill: `${REPO}/blob/main/skills/intellirag/SKILL.md`,
  citedWrongAnswers: "https://arxiv.org/abs/2608.26385",
} as const;

/** Questions the pinned p-queue README can answer, and one it can't. */
export const HERO_PROMPTS = [
  "How do I cancel or remove a queued task?",
  "Does onIdle wait for tasks that are already running?",
  "How do I allow four starts per second but two at a time?",
  "What production database password does it specify?",
] as const;

export type Bar = { label: string; value: number; ours?: boolean };
export type BenchTab = {
  id: string;
  tab: string;
  title: string;
  unit: string;
  max: number;
  bars: Bar[];
  note: string;
  source: string;
};

export const BENCHMARKS: BenchTab[] = [
  {
    id: "issues",
    tab: "Bug → file",
    title: "Right file ranked first, 170 real GitHub issues (SWE-bench Lite)",
    unit: "%",
    max: 100,
    bars: [
      { label: "IntelliRAG + code links", value: 45.3, ours: true },
      { label: "IntelliRAG, text match only", value: 35.3 },
      { label: "Top 5, with code links", value: 65.9, ours: true },
      { label: "Top 5, text match only", value: 60.6 },
    ],
    note: "File-level localization on pytest, sphinx, scikit-learn and django. The lift was tuned on sympy only.",
    source: LINKS.githubIssues,
  },
  {
    id: "evidence",
    tab: "Evidence kept",
    title: "Required evidence that reached the answer, p-queue README + 3 unrelated docs",
    unit: "%",
    max: 100,
    bars: [
      { label: "IntelliRAG", value: 83.3, ours: true },
      { label: "Plain BM25, same token budget", value: 63.3 },
      { label: "IntelliRAG, README alone", value: 73.3, ours: true },
      { label: "Plain BM25, README alone", value: 73.3 },
    ],
    note: "15 project-written questions on one README. A tie on the clean corpus; the gap opens when unrelated documents compete.",
    source: LINKS.repoSupport,
  },
  {
    id: "code",
    tab: "Code search",
    title: "nDCG@10 on CoSQA, 313 real web queries against 6,267 Python functions",
    unit: "",
    max: 60,
    bars: [
      { label: "IntelliRAG search bar", value: 46.42, ours: true },
      { label: "+ name and docstring fields", value: 45.82 },
      { label: "+ identifier-aware tokens", value: 45.49 },
      { label: "BM25", value: 42.86 },
    ],
    note: "Lexical, no model and no GPU. Dense code embeddings score higher on similar sets.",
    source: LINKS.codeSearch,
  },
  {
    id: "refusal",
    tab: "Refusals",
    title: "Questions the source cannot answer that were refused",
    unit: "",
    max: 5,
    bars: [
      { label: "IntelliRAG evidence gate", value: 5, ours: true },
      { label: "Plain BM25 (has no refusal)", value: 0 },
    ],
    note: "5 unsupported or adversarial probes, re-run on 16 Dec 2026. It is weaker when a question reuses the source's own words.",
    source: LINKS.repoSupport,
  },
];

/**
 * A real retrieval trace: eval case `completion` from the repo-support run on
 * 16 Dec 2026 (local CPU, no network, no model). Timings are per stage.
 */
export const TRACE_CASE = {
  question: "Our onEmpty handler writes a final report while jobs may still run. What should replace it?",
  quote: "Returns a promise that settles when the queue becomes empty, and all promises have completed.",
  api: ".onIdle()",
} as const;

export const TRACE = [
  { t: "0.00 ms", label: "Question reduced to its distinctive terms", tail: "10 terms" },
  { t: "0.15 ms", label: "Keyword search over 19 passages", tail: "12 candidates" },
  { t: "3.73 ms", label: "Calibrated rerank", tail: "3 kept" },
  { t: "0.68 ms", label: "Packed into the 1,400-token budget", tail: "1,386 used" },
  { t: "gate", label: "Evidence gate: support found", tail: "cite" },
] as const;

export const GATES = [
  { name: "Retrieval and storage tests", detail: "about 600 cases on every push", ok: true },
  { name: "Type check and production build", detail: "web-quality workflow", ok: true },
  { name: "Conversation eval --check", detail: "14 conversations, 42 turns, fails if a number drops", ok: true },
  { name: "Learning eval --check", detail: "ratings, paraphrases and wrong ratings", ok: true },
  { name: "CoSQA code search --check", detail: "search bar must beat BM25", ok: true },
  { name: "MCP server over stdio", detail: "mcp workflow", ok: true },
] as const;

export const USE_CASES = [
  {
    who: "Before you add a dependency",
    what: "Ask the library's README how it really behaves and get the exact line, or a plain no.",
    ask: "Does .clear() stop tasks that are already running?",
    href: "/lab?q=" + encodeURIComponent("Does .clear() stop tasks that are already running?"),
  },
  {
    who: "When a bug report lands",
    what: "Paste the issue as written. The files that define the names it mentions rank first.",
    ask: "Subquery.as_sql() returns invalid SQL",
    href: "/lab?q=" + encodeURIComponent("Subquery.as_sql() returns invalid SQL"),
  },
  {
    who: "Before your agent quotes docs",
    what: "Claude Code or Codex calls IntelliRAG over MCP and gets passages or a refusal, never a guess.",
    ask: "ask(\"is the interval sliding or fixed?\")",
    href: "#agents",
  },
  {
    who: "When you write the docs",
    what: "Every refusal is a question your docs don't answer yet. That's your to-do list.",
    ask: "Where do we document rate limits?",
    href: "/lab?q=" + encodeURIComponent("Where do we document rate limits?"),
  },
] as const;

export const CONNECT = {
  claude: "claude mcp add intellirag -- npx -y github:charan-rathore/IntelliRAG",
  codex: `# ~/.codex/config.toml
[mcp_servers.intellirag]
command = "npx"
args = ["-y", "github:charan-rathore/IntelliRAG"]`,
  hermes: `# ~/.hermes/config.yaml
mcp_servers:
  intellirag:
    command: npx
    args: ["-y", "github:charan-rathore/IntelliRAG"]`,
  prompt:
    "Before you quote this repo's docs, call the intellirag MCP tool `ask` with the question. Quote only the passages it returns, cite them, and say so plainly if it refuses.",
  tools: ["index_folder", "index_github", "ask", "search", "feedback", "new_topic", "sources"],
} as const;

export const FAQ: Record<string, { q: string; a: string }[]> = {
  Using: [
    { q: "Do I need an API key?", a: "No. Without a key you get quoted passages from the source, exactly as the public demo shows. Add an OpenRouter or Gemini key locally and it also writes a cited answer from those passages." },
    { q: "What can I point it at?", a: "A public GitHub repository at a pinned commit, a single file, or a pasted document. Locally the index is a file on disk; the public demo only serves its pinned sources." },
    { q: "How do I use it from my coding agent?", a: "Add the MCP server (one line for Claude Code). It exposes seven tools, and the agent gets passages or a refusal back." },
  ],
  Accuracy: [
    { q: "How does it decide to refuse?", a: "Before any model runs, each passage must clear a keyword-match floor, share enough of the question's distinctive words, and score at least 62% of the best passage. If none pass, you get a refusal and no citations." },
    { q: "Where does the refusal fall short?", a: "When a question reuses the source's own words to ask about something it doesn't cover. The answer then lists the question words no passage contains, so the gap stays visible." },
    { q: "Are the benchmarks independent?", a: "SWE-bench Lite and CoSQA are external datasets. The repo-support set is one README with project-written questions, so treat it as exploratory. Every run is checked into eval/." },
  ],
  "Self-hosting": [
    { q: "How do I run it?", a: "Clone the repo, then in web/ run npm ci and npm run dev. Node 20 or newer. The database is a local file unless you set a Postgres URL." },
    { q: "Is it open source?", a: "Yes, MIT. The web app, the MCP server and the eval harness are all in one repository." },
  ],
};
