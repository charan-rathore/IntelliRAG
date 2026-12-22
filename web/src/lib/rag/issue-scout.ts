/**
 * Issue Scout: which open issues in a repository should *this* person pick up,
 * where in the code to look, and how to reproduce it first.
 *
 * Pure functions only (no network), so every decision is unit-testable and
 * explainable. The server half (issue-scout.server.ts) fetches the inputs.
 *
 * Grounding:
 * - Personalisation follows PFIRec (Xiao et al., ASE 2023, arXiv:2308.09038):
 *   the issues a contributor resolves share language, task type and domain,
 *   and expertise and OSS experience drive which ones fit. Generic "good first
 *   issue" labels alone mismatch most newcomers.
 * - Localisation starts from explicit evidence in the issue (stack-trace paths,
 *   named files and symbols), then lexical retrieval over the file tree, as
 *   IR-first localisers do (CoSIL, arXiv:2503.22424; LocAgent, arXiv:2503.09089).
 * - The guide puts a *failing* test first, the way Issue2Test
 *   (arXiv:2503.16320) frames reproduction: a test that fails for the reason
 *   the issue describes.
 *
 * Same contract as the rest of IntelliRAG: every reason and every suggested
 * file carries the evidence that produced it, and what the issue does not say
 * is listed as missing rather than invented.
 */
import { BM25Index } from "./bm25";
import { contentTokens } from "./text";

// ---------- inputs ----------

export type ScoutIssue = {
  number: number;
  title: string;
  body: string | null;
  url: string;
  labels: string[];
  comments: number;
  createdAt: string;
  updatedAt: string;
  assignees: string[];
  author: string;
  /** Comment bodies, when fetched; used to spot claims and linked fixes. */
  commentBodies?: string[];
};

export type ContributorProfile = {
  login: string;
  /** Language → weight (bytes or PR count share), any scale; normalised here. */
  languages: Record<string, number>;
  /** Titles of the person's merged PRs anywhere on GitHub. */
  mergedPrTitles: string[];
  mergedPrCount: number;
};

// ---------- reproduction evidence ----------

export type Repro = {
  steps: string[];
  /** Code or commands a person could run. */
  codeBlocks: string[];
  /** Pasted tracebacks and logs: what it printed, never something to run. */
  outputs: string[];
  errors: string[];
  expected: string | null;
  actual: string | null;
  environment: string[];
  /** Plain-language list of what a reproduction would need but the issue lacks. */
  missing: string[];
};

const SECTION = (names: string) =>
  new RegExp(`^\\s{0,3}(?:#{1,6}\\s*|\\*\\*)?(?:${names})\\b[^\\n]*\\n([\\s\\S]*?)(?=^\\s{0,3}(?:#{1,6}\\s|\\*\\*[A-Z])|$(?![\\s\\S]))`, "im");

function section(body: string, names: string): string | null {
  const m = body.match(SECTION(names));
  const text = m?.[1]?.trim();
  return text ? text : null;
}

/** pytest marks its failure lines with "E   "; the message is what follows. */
const stripRunner = (line: string) => line.trim().replace(/^E\s{2,}/, "");
const ERROR_LINE = /^(?:[\w.]*(?:Error|Exception|Panic)|panic|fatal|FAILED)\b[:\s]/;

/**
 * Is this block something the program printed, rather than something to run?
 * Reports paste both, and telling someone to run a traceback is worse than
 * saying nothing. Only marks that a program leaves count; code that merely
 * mentions an exception does not.
 */
export function isProgramOutput(block: string): boolean {
  return (
    /^Traceback \(most recent call last\)/m.test(block) ||
    /^E\s{2,}\S/m.test(block) ||
    /\bthread '.*' panicked at\b/.test(block) ||
    /^\s+at (?:.+ \()?(?:\S+:\d+:\d+|<anonymous>|node:)/m.test(block) ||
    /^\S*\.\w+:\d+: \w*(?:Error|Exception)\b/m.test(block)
  );
}

/** Versions people state in a sentence ("Windows 10 …", "with pytest 6.2.2") instead of a form field. */
function versionsInProse(text: string): string[] {
  const found = new Map<string, string>();
  const add = (name: string, version: string) => {
    if (!found.has(name.toLowerCase())) found.set(name.toLowerCase(), `${name} ${version}`);
  };
  for (const m of text.matchAll(/\b(Windows|macOS|Ubuntu|Debian|Fedora|Alpine|Python|Node(?:\.js)?|Java|Rust|Ruby|PHP)\s+v?(\d+(?:\.\d+)*)\b/gi)) add(m[1]!, m[2]!);
  // Any other name needs all three parts, so "section 3.2" is not a version.
  for (const m of text.matchAll(/\b(?:with|using|on|in|version of)\s+([A-Za-z][\w-]{1,30})\s+v?(\d+\.\d+\.\d+)\b/g)) add(m[1]!, m[2]!);
  return [...found.values()].slice(0, 6);
}

export function extractRepro(rawBody: string | null): Repro {
  const body = (rawBody ?? "").replace(/\r\n/g, "\n").replace(/<!--[\s\S]*?-->/g, "");
  const blocks = [...body.matchAll(/```[^\n]*\n([\s\S]*?)```/g)].map((m) => m[1]!.trim()).filter(Boolean);
  const outputs = blocks.filter(isProgramOutput);
  const codeBlocks = blocks.filter((b) => !isProgramOutput(b));
  const stepsText = section(body, "steps to reproduce|reproduction|to reproduce|repro|how to reproduce|minimal reproduction");
  const steps = stepsText
    ? stepsText
        .split("\n")
        .map((l) => l.match(/^\s*(?:\d+[.)]|[-*])\s+(.+)/)?.[1]?.trim())
        .filter((s): s is string => Boolean(s))
    : [];
  const errorLines = new Set<string>();
  for (const line of body.split("\n")) {
    const t = stripRunner(line);
    if (
      ERROR_LINE.test(t) ||
      /^Traceback \(most recent call last\)/.test(t) ||
      /\bthread '.*' panicked at\b/.test(t)
    ) {
      errorLines.add(t.slice(0, 300));
    }
  }
  const expected = section(body, "expected(?: behaviou?r| result| output)?");
  const actual = section(body, "actual(?: behaviou?r| result| output)?|current behaviou?r|what happened|observed");
  const environment = [
    ...body.matchAll(/^\s*[-*]?\s*(?:\*\*)?((?:os|platform|node|python|rust|go|java|browser|version|[\w.-]+ version)(?:\*\*)?\s*[:=]\s*[^\n]{1,80})/gim),
  ].map((m) => m[1]!.replace(/\*\*/g, "").trim());
  if (!environment.length) environment.push(...versionsInProse(body.replace(/```[\s\S]*?```/g, " ")));

  const missing: string[] = [];
  if (!steps.length && !codeBlocks.length) missing.push("steps or a code snippet that triggers the problem");
  if (!expected) missing.push("what the reporter expected to happen");
  if (!actual && !errorLines.size) missing.push("what actually happened (an error message or wrong output)");
  if (!environment.length) missing.push("versions (the library, runtime and OS)");
  return { steps, codeBlocks, outputs, errors: [...errorLines], expected, actual, environment, missing };
}

// ---------- issue features ----------

const BUG_LABEL = /\b(bug|defect|regression|crash|error|broken)\b/i;
const FRIENDLY_LABEL = /good[ -]first[ -]issue|help[ -]wanted|beginner|easy|starter|contributions? welcome|up[ -]for[ -]grabs/i;
const BLOCKED_LABEL = /\b(wontfix|won't fix|invalid|duplicate|question|discussion|needs[ -]design|blocked|on[ -]hold|stale)\b/i;
const CLAIM = /\b(i(?:'d| would) like to (?:work on|take|pick)|can i (?:work on|take|pick)|i(?:'ll| will) (?:work on|take|pick) (?:this|it)|assign (?:this|it) to me|i'?m working on (?:this|it))\b/i;
const LINKED_FIX = /\b(?:fixed|closed|resolved|addressed) (?:by|in|via) (?:#\d+|https:\/\/github\.com\/\S+\/pull\/\d+)|\bopened (?:a )?(?:pr|pull request)\b/i;

export type IssueFeatures = {
  isBug: boolean;
  friendlyLabel: boolean;
  blocked: boolean;
  claimed: boolean;
  likelyHasFix: boolean;
  ageDays: number;
  idleDays: number;
  repro: Repro;
  reproQuality: number; // 0..1
};

export function issueFeatures(issue: ScoutIssue, now: Date): IssueFeatures {
  const labels = issue.labels.join(" ");
  const text = `${issue.title}\n${issue.body ?? ""}`;
  const comments = (issue.commentBodies ?? []).join("\n");
  const repro = extractRepro(issue.body);
  const reproQuality = 1 - repro.missing.length / 4;
  const day = 86_400_000;
  return {
    isBug: BUG_LABEL.test(labels) || /\b(bug|crash|regression|throws|fails?|broken|incorrect|wrong)\b/i.test(issue.title),
    friendlyLabel: FRIENDLY_LABEL.test(labels),
    blocked: BLOCKED_LABEL.test(labels),
    claimed: issue.assignees.length > 0 || CLAIM.test(comments),
    likelyHasFix: LINKED_FIX.test(comments) || LINKED_FIX.test(text),
    ageDays: Math.max(0, Math.round((now.getTime() - Date.parse(issue.createdAt)) / day)),
    idleDays: Math.max(0, Math.round((now.getTime() - Date.parse(issue.updatedAt)) / day)),
    repro,
    reproQuality,
  };
}

// ---------- personal fit ----------

function normalise(weights: Record<string, number>): Record<string, number> {
  const total = Object.values(weights).reduce((a, b) => a + Math.max(0, b), 0);
  if (!total) return {};
  return Object.fromEntries(Object.entries(weights).map(([k, v]) => [k.toLowerCase(), Math.max(0, v) / total]));
}

export type ScoredIssue = {
  issue: ScoutIssue;
  features: IssueFeatures;
  score: number;
  /** Plain-language reasons, each tied to a signal. Positive and negative. */
  reasons: Array<{ sign: "+" | "-"; text: string }>;
  pickable: boolean;
};

/**
 * Rank issues for one contributor. `repoLanguages` is the repository's own
 * language mix (GitHub /languages), used to judge whether the person's
 * languages are the ones this repo's fixes are written in.
 */
export function rankIssues(
  issues: ScoutIssue[],
  profile: ContributorProfile | null,
  repoLanguages: Record<string, number>,
  now = new Date(),
): ScoredIssue[] {
  const personLang = normalise(profile?.languages ?? {});
  const repoLang = normalise(repoLanguages);
  const languageFit = Object.keys(repoLang).reduce((s, l) => s + Math.min(repoLang[l]!, personLang[l] ?? 0), 0);
  const topRepoLang = Object.entries(repoLang).sort((a, b) => b[1] - a[1])[0]?.[0];

  // Topic fit: BM25 of each issue against everything the person has shipped.
  const history = profile?.mergedPrTitles ?? [];
  const historyIndex = history.length ? new BM25Index(history.map((t, i) => ({ id: String(i), text: t }))) : null;
  const experience = Math.min(1, (profile?.mergedPrCount ?? 0) / 20);

  const scored = issues.map((issue): ScoredIssue => {
    const f = issueFeatures(issue, now);
    const reasons: ScoredIssue["reasons"] = [];
    let score = 0;

    if (f.isBug) {
      score += 1.0;
      reasons.push({ sign: "+", text: "It's a bug, so a reproduction and a test can prove the fix." });
    }
    if (f.friendlyLabel) {
      score += 0.8 * (1 - experience);
      reasons.push({ sign: "+", text: `Labelled ${issue.labels.find((l) => FRIENDLY_LABEL.test(l))}, so maintainers expect outside help.` });
    }
    score += 1.2 * f.reproQuality;
    if (f.reproQuality >= 0.75) reasons.push({ sign: "+", text: "The report already has enough to reproduce it." });
    else if (f.repro.missing.length) reasons.push({ sign: "-", text: `The report is missing ${f.repro.missing[0]}.` });

    if (profile) {
      score += 1.5 * languageFit;
      if (topRepoLang && (personLang[topRepoLang] ?? 0) > 0.05) {
        reasons.push({ sign: "+", text: `Most of this repo is ${topRepoLang}, which you write regularly.` });
      } else if (topRepoLang) {
        reasons.push({ sign: "-", text: `Most of this repo is ${topRepoLang}, which isn't in your recent work.` });
      }
      if (historyIndex) {
        const hits = historyIndex.search(`${issue.title} ${issue.labels.join(" ")}`, 1);
        const top = hits[0];
        if (top && top.score > 2) {
          score += Math.min(1.2, top.score / 6);
          reasons.push({ sign: "+", text: `Close to work you've merged before: "${top.text}".` });
        }
      }
    }

    // Freshness: a recent report is likely still real; a long-idle one may be dead.
    if (f.idleDays <= 30) score += 0.4;
    else if (f.idleDays > 365) {
      score -= 0.6;
      reasons.push({ sign: "-", text: `No activity for ${f.idleDays} days; check it still reproduces on main.` });
    }
    // Some discussion means maintainers care; a long thread means it's contested.
    if (issue.comments >= 1 && issue.comments <= 8) score += 0.3;
    if (issue.comments > 20) {
      score -= 0.5;
      reasons.push({ sign: "-", text: `${issue.comments} comments: likely contested or design-heavy.` });
    }

    let pickable = true;
    if (f.claimed) {
      pickable = false;
      reasons.push({ sign: "-", text: issue.assignees.length ? `Assigned to ${issue.assignees.join(", ")}.` : "Someone in the thread said they're working on it." });
    }
    if (f.likelyHasFix) {
      pickable = false;
      reasons.push({ sign: "-", text: "The thread points at a pull request that may already fix it." });
    }
    if (f.blocked) {
      pickable = false;
      reasons.push({ sign: "-", text: `Labelled ${issue.labels.find((l) => BLOCKED_LABEL.test(l))}.` });
    }
    return { issue, features: f, score: Math.round(score * 100) / 100, reasons, pickable };
  });

  return scored.sort((a, b) => Number(b.pickable) - Number(a.pickable) || b.score - a.score || a.issue.number - b.issue.number);
}

// ---------- where to look ----------

export type FileLead = { path: string; why: string; strength: "named" | "trace" | "symbol" | "lexical" };

const TRACE_PATH = [
  /File "([^"]+\.\w+)", line \d+/g, // Python
  /\bat (?:[\w$.<>]+ )?\(?((?:[\w@.-]+\/)*[\w.-]+\.(?:[jt]sx?|mjs|cjs)):\d+(?::\d+)?\)?/g, // JS/TS
  /\b((?:[\w-]+\/)+[\w-]+\.(?:rs|go|java|kt|rb|php|c|cc|cpp|h|hpp|cs|swift|py|[jt]sx?)):\d+/g, // path:line
];

/** Match a path seen in a trace or the text (possibly absolute or site-packages) to a repo file. */
function resolveToRepo(candidate: string, files: string[]): string | null {
  const clean = candidate.replace(/\\/g, "/");
  if (files.includes(clean)) return clean;
  const parts = clean.split("/");
  for (let take = Math.min(parts.length, 5); take >= 1; take -= 1) {
    const tail = parts.slice(-take).join("/");
    const match = files.filter((f) => f === tail || f.endsWith(`/${tail}`));
    if (match.length === 1) return match[0]!;
    if (match.length > 1 && take === 1) return null; // ambiguous basename
  }
  return null;
}

export function locateFiles(issue: Pick<ScoutIssue, "title" | "body">, files: string[], limit = 5): FileLead[] {
  const text = `${issue.title}\n${issue.body ?? ""}`;
  const leads = new Map<string, FileLead>();
  const add = (lead: FileLead) => {
    if (!leads.has(lead.path)) leads.set(lead.path, lead);
  };

  for (const re of TRACE_PATH) {
    for (const m of text.matchAll(re)) {
      const hit = resolveToRepo(m[1]!, files);
      if (hit) add({ path: hit, why: `appears in the stack trace (${m[0].slice(0, 80)})`, strength: "trace" });
    }
  }
  for (const m of text.matchAll(/`([\w@./-]+\.[a-z]{1,5})`|\b((?:[\w-]+\/)+[\w.-]+\.[a-z]{1,5})\b/gi)) {
    const hit = resolveToRepo(m[1] ?? m[2]!, files);
    if (hit) add({ path: hit, why: `the issue names it (\`${m[1] ?? m[2]}\`)`, strength: "named" });
  }
  // Symbols in backticks (`useQuery`, `Client.close`) → files whose basename matches.
  for (const m of text.matchAll(/`([A-Za-z_][\w]*(?:\.[A-Za-z_]\w*)?)\(?\)?`/g)) {
    const sym = m[1]!.split(".").pop()!.toLowerCase();
    if (sym.length < 4) continue;
    const match = files.filter((f) => {
      const base = f.split("/").pop()!.replace(/\.\w+$/, "").toLowerCase().replace(/[-_]/g, "");
      return base === sym.replace(/[-_]/g, "") && !isTestPath(f);
    });
    if (match.length === 1) add({ path: match[0]!, why: `a file is named after \`${m[1]}\`, which the issue mentions`, strength: "symbol" });
  }
  if (leads.size < limit) {
    const index = new BM25Index(
      files.filter((f) => !isTestPath(f)).map((f) => ({ id: f, text: f.replace(/[/_.-]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2") })),
    );
    // BM25 orders the candidates; a lead needs a title word in the file's own
    // name (not just its directory), because absolute BM25 scores shift with
    // repository size and a fixed cut-off would be arbitrary.
    // A bug is fixed in code, so a page about the feature comes after the file
    // that implements it, however similar the names.
    const titleTerms = new Set(contentTokens(issue.title));
    const hits = index.search([...titleTerms].join(" "), limit * 3);
    for (const hit of [...hits.filter((h) => !isDocPath(h.id)), ...hits.filter((h) => isDocPath(h.id))]) {
      const base = hit.id.split("/").pop()!.replace(/\.\w+$/, "");
      const baseTerms = contentTokens(base.replace(/[_.-]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2"));
      const shared = baseTerms.filter((t) => titleTerms.has(t) && t.length >= 4);
      if (!shared.length) continue;
      add({ path: hit.id, why: `its file name shares "${shared[0]}" with the issue title (weak lead: confirm by reading it)`, strength: "lexical" });
      if (leads.size >= limit) break;
    }
  }
  return [...leads.values()].slice(0, limit);
}

export function isDocPath(path: string): boolean {
  return /\.(md|mdx|rst|txt|adoc)$/i.test(path) || /^(docs?|changelog)\//i.test(path);
}

export function isTestPath(path: string): boolean {
  return /(^|\/)(tests?|__tests__|spec|testing)(\/|$)|[._-](test|spec)\.\w+$|(^|\/)test_[^/]+\.py$|_test\.(go|py|rs)$/i.test(path);
}

/** The existing test file a reproduction test most naturally goes in. */
export function suggestTestFile(source: string, files: string[]): string | null {
  const base = source.split("/").pop()!.replace(/\.\w+$/, "").toLowerCase();
  const tests = files.filter(isTestPath);
  const byName = tests.filter((t) => {
    const tb = t.split("/").pop()!.toLowerCase();
    return tb.includes(base) && base.length >= 3;
  });
  if (byName.length) {
    // Prefer the one closest in the tree.
    const dir = source.split("/").slice(0, -1);
    return byName.sort((a, b) => sharedPrefix(b, dir) - sharedPrefix(a, dir) || a.length - b.length)[0]!;
  }
  return null;
}

function sharedPrefix(path: string, dir: string[]): number {
  const p = path.split("/");
  let n = 0;
  while (n < dir.length && p[n] === dir[n]) n += 1;
  return n;
}

// ---------- the guide ----------

export type GuideStep = { title: string; detail: string; evidence: "issue" | "repo" | "missing" };

/** A plain-language, ordered plan. Steps backed by nothing say so. */
export function buildGuide(scored: ScoredIssue, leads: FileLead[], files: string[], testCommand: string | null): GuideStep[] {
  const { issue, features } = scored;
  const r = features.repro;
  const steps: GuideStep[] = [];

  steps.push(
    testCommand
      ? { title: "Get the tests running first", detail: `Clone the repo and run \`${testCommand}\` before changing anything, so you know what "green" looks like.`, evidence: "repo" }
      : { title: "Get the tests running first", detail: "Clone the repo and find how its tests run (CONTRIBUTING.md, the CI workflow, or package scripts). Nothing in the files fetched says the command.", evidence: "missing" },
  );

  if (r.steps.length || r.codeBlocks.length) {
    const how = r.steps.length ? r.steps.map((s, i) => `${i + 1}. ${s}`).join("\n") : "Run the snippet from the issue:\n" + r.codeBlocks[0]!.slice(0, 600);
    const see = r.errors[0] ?? r.actual;
    steps.push({ title: "Reproduce it by hand", detail: `${how}${see ? `\n\nYou should see: ${see.slice(0, 200)}` : ""}`, evidence: "issue" });
  } else {
    steps.push({
      title: "Reproduce it by hand",
      detail: `The issue doesn't say how to trigger it. Before writing code, ask the reporter in the thread for ${r.missing.join(", ")}.`,
      evidence: "missing",
    });
  }

  const primary = leads[0];
  const testFile = primary ? suggestTestFile(primary.path, files) : null;
  steps.push({
    title: "Turn it into a failing test",
    detail:
      (testFile
        ? `Add a test to \`${testFile}\` that does what the reproduction does`
        : primary
          ? `Add a test next to \`${primary.path}\` (no existing test file matches it by name) that does what the reproduction does`
          : "Add a test that does what the reproduction does") +
      (r.expected ? `, and asserts the expected behaviour: ${r.expected.slice(0, 160)}` : ", and asserts the correct behaviour") +
      ". Run it and watch it fail for the same reason the issue describes. A test that fails for a different reason doesn't count.",
    evidence: testFile ? "repo" : primary ? "repo" : "missing",
  });

  steps.push(
    leads.length
      ? {
          title: "Where to look",
          detail: leads.map((l) => `\`${l.path}\`: ${l.why}`).join("\n"),
          evidence: leads.some((l) => l.strength !== "lexical") ? "issue" : "repo",
        }
      : { title: "Where to look", detail: "Nothing in the issue points at a file. Search the code for the error message or the function named in the title.", evidence: "missing" },
  );

  steps.push({
    title: "Fix, then prove it",
    detail: `Make the smallest change that turns your test green, run the full suite, and open a PR that says "Fixes #${issue.number}" and shows the test failing before and passing after.`,
    evidence: "issue",
  });
  return steps;
}
