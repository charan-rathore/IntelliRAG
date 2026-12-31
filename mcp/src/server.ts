/**
 * IntelliRAG as an MCP server (stdio, JSON-RPC 2.0). No dependencies: the
 * protocol is a few messages, and the retrieval is web/src/lib/rag bundled in.
 *
 *   claude mcp add intellirag -- npx -y github:charan-rathore/IntelliRAG
 *   codex: [mcp_servers.intellirag] command = "npx", args = ["-y", "github:charan-rathore/IntelliRAG"]
 *   hermes: mcp_servers: { intellirag: { command: npx, args: [-y, github:charan-rathore/IntelliRAG] } }
 */
import { createInterface } from "node:readline";
import { folderCorpus, githubCorpus, type Corpus } from "./corpus";
import { ask, feedback, resetSession, search } from "./engine";
import { webSearch } from "../../web/src/lib/web-search";
import { checkChanges, checkPull, explainChange } from "./review";
import { findIssue } from "./issues";
import { repoFrom } from "../../web/src/lib/landing-repo";
import { MOST_PROJECTS, outsiders } from "../../web/src/lib/rag/outsiders";

const VERSION = "0.1.0";
const PROTOCOL = "2025-06-18";
const corpora = new Map<string, Corpus>();
let current: Corpus | null = null;

/** Set by whoever runs the server (EXA_API_KEY, or TAVILY_API_KEY). Without a key the tool isn't listed. */
const web = webSearch();

const corpusArg = { type: "string", description: "Corpus id from index_folder or index_github. Defaults to the last one indexed." };
const TOOLS = [
  {
    name: "index_folder",
    description: "Index a folder on this machine (docs and source) so questions can be answered from it. Use the repository you are working in.",
    inputSchema: { type: "object", properties: { path: { type: "string", description: "Folder to index. Defaults to the server's working directory." }, include: { type: "string", enum: ["all", "docs"], description: "all: docs and source (default). docs: Markdown and text only." } } },
  },
  {
    name: "index_github",
    description: "Index a public GitHub repository pinned to one commit. Docs only by default; include all to add source files.",
    inputSchema: { type: "object", required: ["repo"], properties: { repo: { type: "string", description: "owner/repo" }, ref: { type: "string", description: "Branch, tag or commit. Default: the default branch's head." }, include: { type: "string", enum: ["docs", "all"] } } },
  },
  {
    name: "ask",
    description: "Supported evidence for a question, or a refusal when the corpus does not support an answer. Pass the same session for follow-ups: they are read with the earlier questions on their topic. Cite passages by file and heading; never answer past what they say.",
    inputSchema: { type: "object", required: ["question"], properties: { question: { type: "string" }, session: { type: "string", description: "Any stable id for this task's conversation." }, corpus: corpusArg } },
  },
  {
    name: "search",
    description: "Ranked candidate passages before the support gate, for exploring a corpus. Not evidence: use ask for anything you will state as fact.",
    inputSchema: { type: "object", required: ["query"], properties: { query: { type: "string" }, limit: { type: "number", minimum: 1, maximum: 20 }, corpus: corpusArg } },
  },
  {
    name: "feedback",
    description: "Mark a passage (from ask, or a search result that answered the session's last question) helpful or not. The corpus remembers it across sessions: later questions worded like this one find that passage.",
    inputSchema: { type: "object", required: ["session", "ref", "helpful"], properties: { session: { type: "string" }, ref: { type: "string", description: "A passage ref from ask." }, helpful: { type: "boolean" } } },
  },
  {
    name: "new_topic",
    description: "Forget a session's earlier questions, so the next one is searched on its own.",
    inputSchema: { type: "object", required: ["session"], properties: { session: { type: "string" } } },
  },
  {
    name: "sources",
    description: "The corpora indexed in this session: id, origin (path or owner/repo@sha), files and passages.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "check_changes",
    description: "Before you commit or open a pull request: check the local changes against the rest of the repository. Finds calls elsewhere to a function you removed or whose arguments you changed, and functions you added that the repository already has under the same name. Also says if it would conflict with the main branch, and points at leftovers such as '... rest of the code' or a pasted key. No model is used unless JEV_API_KEY is set, which adds a second look at comments, swallowed errors, unrelated edits and the project's own rules. Python, JavaScript, TypeScript, Go and Rust.",
    inputSchema: { type: "object", properties: { about: { type: "string", description: "What the change is for, in the person's words. Helps find edits that don't belong." }, path: { type: "string", description: "The git repository. Defaults to the server's working directory." }, base: { type: "string", description: "Branch or commit to compare with. Default: where this branch left the default branch." } } },
  },
  {
    name: "explain_change",
    description: "Before opening a pull request: the questions a maintainer will ask about the local change, for the PERSON to answer. Call it without answers, put the questions to them, and pass back exactly what they wrote. It says which answers don't explain the change yet. Never write or improve an answer yourself: the point is that they understand what they're sending.",
    inputSchema: { type: "object", properties: { broke: { type: "string", description: "Their answer to what went wrong." }, why: { type: "string", description: "Their answer to why it happened." }, know: { type: "string", description: "Their answer to how they know it's fixed." }, path: { type: "string" }, base: { type: "string" } } },
  },
  {
    name: "find_issue",
    description: "Open issues in a public GitHub project that nobody is working on, for somebody who wants to contribute: who already tried, how much each one matters and why, which files to open and how the project treats outsiders. Pass one issue's link to ask about that one.",
    inputSchema: { type: "object", required: ["repo"], properties: { repo: { type: "string", description: "owner/name, or an issue's link." }, likes: { type: "string", description: "What they'd like to work on, in a few words: typing, docs, windows." }, user: { type: "string", description: "Their GitHub username, to rank by what they've done before." }, first: { type: "boolean", description: "True for a first contribution." } } },
  },
  {
    name: "will_it_land",
    description: "Whether a public GitHub project merges work from strangers, for one to three projects side by side, counted from every pull request sent one to four months ago. Also says what to do when somebody commented on an issue or sent a pull request and nobody answered. Don't guess these from memory.",
    inputSchema: { type: "object", required: ["repos"], properties: { repos: { type: "array", minItems: 1, maxItems: MOST_PROJECTS, items: { type: "string" }, description: "Each as owner/name or a GitHub link." } } },
  },
  {
    name: "check_pull_request",
    description: "For whoever reviews a public GitHub pull request: earlier attempts at the same issue, calls elsewhere that it leaves behind, functions the repository already had, which file to read first, and questions to put to the author. It never says whether AI wrote it, and neither should you on the strength of this.",
    inputSchema: { type: "object", required: ["pull"], properties: { pull: { type: "string", description: "Its link, or owner/name#12." } } },
  },
  ...(web ? [{
    name: "search_web",
    description: `Search the web with ${web.name}, for what the indexed corpus doesn't cover: after ask refuses, or when the answer may have changed since your training cutoff. Results are leads from other sites, not evidence from the corpus: cite their URL and say they come from the web.`,
    inputSchema: { type: "object", required: ["query", "objective"], properties: {
      query: { type: "string", description: "What to search for, in plain words, with the project's name." },
      // Exa's own wording: it tunes ranking on this field. https://exa.ai/docs/search/best-practices
      objective: { type: "string", description: "Goal for this search turn; say which documents should rank first, which should be excluded, and what specific facts or figures to pull from them." },
    } },
  }] : []),
];

function pick(id?: string): Corpus {
  const c = id ? corpora.get(id) : current;
  if (!c) throw new Error(id ? `No corpus "${id}". Call sources to list them.` : "Nothing indexed yet. Call index_folder or index_github first.");
  return c;
}

function keep(c: Corpus) {
  corpora.set(c.id, c);
  current = c;
  return { corpus: c.id, origin: c.origin, files: c.files, unread: c.unread, passages: c.rows.length };
}

function render(answer: ReturnType<typeof ask>): string {
  const lines: string[] = [];
  if (answer.reading?.mode && answer.reading.mode !== "fresh") lines.push(`Reading: ${answer.reading.why}`);
  if (answer.refused) {
    lines.push(`REFUSED. ${answer.reason}`, answer.unread
      ? `${answer.unread} So say it wasn't found in the ${answer.files} files read, not that it doesn't exist. Do not answer from memory.`
      : "Say the source does not establish this. Do not answer from memory.");
  } else {
    lines.push(`${answer.passages.length} supported passage${answer.passages.length === 1 ? "" : "s"} from ${answer.origin}:`);
    for (const p of answer.passages) lines.push("", `[${p.ref}] ${p.file}${p.heading ? ` › ${p.heading}` : ""}${p.symbol ? ` (${p.symbol})` : ""}`, p.text);
    if (answer.coverage?.missing.length) lines.push("", `Not mentioned in any passage: ${answer.coverage.missing.join(", ")}. Don't claim those parts.`);
  }
  return lines.join("\n");
}

async function call(name: string, a: any): Promise<{ text: string; data: unknown }> {
  switch (name) {
    case "index_folder": { const r = keep(folderCorpus(a.path ?? ".", a.include ?? "all")); return { text: `Indexed ${r.files} files (${r.passages} passages) as ${r.corpus}.${r.unread ? ` ${r.unread}` : ""}`, data: r }; }
    case "index_github": { const r = keep(await githubCorpus(a.repo, { ref: a.ref, include: a.include, token: process.env.GITHUB_TOKEN })); return { text: `Indexed ${r.files} files (${r.passages} passages) from ${r.origin} as ${r.corpus}.${r.unread ? ` ${r.unread}` : ""}`, data: r }; }
    case "ask": {
      if (typeof a.question !== "string") throw new Error("Missing or invalid required argument: question (a string to answer from the corpus).");
      const r = ask(pick(a.corpus), a.question, a.session);
      return { text: render(r), data: r };
    }
    case "search": {
      if (typeof a.query !== "string") throw new Error("Missing or invalid required argument: query (a string to rank passages for).");
      const r = search(pick(a.corpus), a.query, Math.min(20, Math.max(1, Number(a.limit) || 8))); return { text: r.map((p) => `[${p.ref}] ${p.score} ${p.file}${p.heading ? ` › ${p.heading}` : ""}`).join("\n") || "No candidates.", data: r }; }
    case "feedback": { const ok = feedback(String(a.session), String(a.ref), Boolean(a.helpful), current ?? undefined); return { text: ok ? "Noted. Questions worded like this one will find that passage." : "Ask something in this session first.", data: { ok } }; }
    case "new_topic": { resetSession(String(a.session)); return { text: "The next question will be searched on its own.", data: { ok: true } }; }
    case "sources": { const r = [...corpora.values()].map((c) => ({ corpus: c.id, origin: c.origin, files: c.files, unread: c.unread, passages: c.rows.length, current: c === current })); return { text: r.map((c) => `${c.current ? "*" : " "} ${c.corpus}  ${c.origin}  ${c.files} files${c.unread ? `  ${c.unread}` : ""}`).join("\n") || "Nothing indexed yet.", data: r }; }
    case "check_changes": { const r = await checkChanges(typeof a.path === "string" ? a.path : ".", typeof a.base === "string" ? a.base : undefined, typeof a.about === "string" ? a.about : ""); return { text: r.text, data: r.data }; }
    case "explain_change": {
      const one = (k: string) => (typeof a[k] === "string" ? a[k].slice(0, 4000) : "");
      const r = await explainChange(one("path") || ".", one("base") || undefined, { broke: one("broke"), why: one("why"), know: one("know") }); return { text: r.text, data: r.data };
    }
    case "find_issue": {
      if (typeof a.repo !== "string") throw new Error("Missing or invalid required argument: repo (owner/name, or an issue's link).");
      const r = await findIssue({ repo: a.repo, likes: typeof a.likes === "string" ? a.likes : undefined, user: typeof a.user === "string" ? a.user : undefined, first: a.first === true }); return { text: r.text, data: r.data };
    }
    case "will_it_land": {
      const asked = (Array.isArray(a.repos) ? a.repos : [a.repos]).filter((r: unknown): r is string => typeof r === "string" && repoFrom(r) !== null);
      if (!asked.length || asked.length > MOST_PROJECTS) throw new Error("Missing or invalid required argument: repos (one to three projects, each as owner/name).");
      const r = await outsiders(asked, process.env.GITHUB_TOKEN); return { text: r.text, data: r.data };
    }
    case "check_pull_request": {
      if (typeof a.pull !== "string") throw new Error("Missing or invalid required argument: pull (a pull request's link, or owner/name#12).");
      const r = await checkPull(a.pull, process.env.GITHUB_TOKEN); return { text: r.text, data: r.data };
    }
    case "search_web": {
      if (!web) throw new Error("Web search needs a key. Set EXA_API_KEY where this server is configured.");
      if (typeof a.query !== "string" || !a.query.trim() || typeof a.objective !== "string" || !a.objective.trim()) throw new Error("Missing or invalid required arguments: query and objective (both strings).");
      const hits = await web.search({ query: a.query, objective: a.objective });
      return { text: hits.map((h) => `${h.title}\n${h.url}\n${h.snippet}`).join("\n\n") || "Nothing found on the web either. Say so.", data: { from: "web", provider: web.name, hits } };
    }
    default: throw new Error(`Unknown tool ${name}`);
  }
}

const send = (msg: object) => process.stdout.write(JSON.stringify(msg) + "\n");

async function handle(msg: any) {
  const { id, method, params } = msg ?? {};
  if (id === undefined) return; // notifications (initialized, cancelled) need no reply
  try {
    if (method === "initialize") {
      return send({ jsonrpc: "2.0", id, result: {
        protocolVersion: typeof params?.protocolVersion === "string" ? params.protocolVersion : PROTOCOL,
        capabilities: { tools: {} },
        serverInfo: { name: "intellirag", version: VERSION },
        instructions: "Index a folder or a GitHub repo, then ask. Answers are supported passages or a refusal; cite them and never go past them. Reuse one session id per task so follow-ups are understood. Before you commit or open a pull request, call check_changes and settle what it finds, then explain_change: the person who sends it answers those questions, not you."
          + (web ? " When ask refuses, call search_web before saying nothing is known, unless you're certain the answer can't have changed since your training cutoff." : ""),
      } });
    }
    if (method === "ping") return send({ jsonrpc: "2.0", id, result: {} });
    if (method === "tools/list") return send({ jsonrpc: "2.0", id, result: { tools: TOOLS } });
    if (method === "tools/call") {
      try {
        const out = await call(params?.name, params?.arguments ?? {});
        // The text says all of it. Sending the data as well made an agent read, and pay for, every answer twice.
        return send({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text: out.text }], ...(process.env.INTELLIRAG_DATA ? { structuredContent: { result: out.data } } : {}) } });
      } catch (e) {
        return send({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text: e instanceof Error ? e.message : String(e) }], isError: true } });
      }
    }
    return send({ jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } });
  } catch (e) {
    return send({ jsonrpc: "2.0", id, error: { code: -32603, message: e instanceof Error ? e.message : String(e) } });
  }
}

// One request at a time, in order: an "ask" sent right after "index_github"
// must see the corpus that call is still building.
let chain: Promise<unknown> = Promise.resolve();
const rl = createInterface({ input: process.stdin });
rl.on("line", (line) => {
  if (!line.trim()) return;
  let msg: unknown;
  try { msg = JSON.parse(line); } catch { return send({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }); }
  chain = chain.then(() => handle(msg));
});
if (process.env.INTELLIRAG_INDEX) {
  try { keep(folderCorpus(process.env.INTELLIRAG_INDEX)); } catch { /* indexed on first call instead */ }
}
