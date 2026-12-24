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

/** The checks every push runs (.github/workflows). */
export const GATES = [
  { name: "Retrieval and storage tests", detail: "about 600 cases on every push", ok: true },
  { name: "Type check and production build", detail: "web-quality workflow", ok: true },
  { name: "Conversation eval --check", detail: "14 conversations, 42 turns, fails if a number drops", ok: true },
  { name: "Learning eval --check", detail: "ratings, paraphrases and wrong ratings", ok: true },
  { name: "CoSQA code search --check", detail: "search bar must beat BM25", ok: true },
  { name: "MCP server over stdio", detail: "mcp workflow", ok: true },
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
    { q: "Where does the refusal fall short?", a: "On questions that borrow the source's own words. We wrote 24 the source can't answer: it refuses 15, up from 3 before December's fix. It also wrongly refuses 4 of 24 it could answer. Every one is listed in eval/refusals." },
    { q: "Are the benchmarks independent?", a: "SWE-bench Lite and CoSQA are external datasets. The repo-support set is one README with project-written questions, so treat it as exploratory. Every run is checked into eval/." },
  ],
  "Self-hosting": [
    { q: "How do I run it?", a: "Clone the repo, then in web/ run npm ci and npm run dev. Node 20 or newer. The database is a local file unless you set a Postgres URL." },
    { q: "Is it open source?", a: "Yes, MIT. The web app, the MCP server and the eval harness are all in one repository." },
  ],
};
