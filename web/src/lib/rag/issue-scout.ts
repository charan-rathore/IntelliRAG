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
import { calmPost } from "../calm";
import { BM25Index } from "./bm25";
import { contentTokens } from "./text";
import { devEntities, type DefinitionIndex } from "./dev-entities";
import { CLAIM_DAYS, claimsOn, asksForIt, whoHasIt } from "./issue-claims";

// ---------- inputs ----------

export type ScoutIssue = {
  number: number;
  title: string;
  body: string | null;
  url: string;
  labels: string[];
  comments: number;
  /** Everyone who gave it a thumbs up, or any other reaction. */
  reactions?: number;
  createdAt: string;
  updatedAt: string;
  assignees: string[];
  author: string;
  /** The release or batch of work the maintainers put it in, while that's still open. */
  milestone?: string;
  /** Comment bodies, when fetched; used to spot claims and linked fixes. */
  commentBodies?: string[];
  /** Which of those were written by someone who can merge here. Same length as `commentBodies`. */
  byMaintainer?: boolean[];
  /** Who wrote each one and when. Same length as `commentBodies`. */
  commentAuthors?: string[];
  commentDates?: string[];
  /** The newest open pull request that says it fixes this issue, and how many do. */
  openFix?: { number: number; url: string; count: number };
  /** Pull requests that said they'd fix it and were closed without being merged, newest first. */
  tried?: Attempt[];
  /** Pull requests that did part of it and were merged, while the issue stayed open. Newest first. */
  landed?: Attempt[];
  /** An open pull request that names this issue without saying it fixes it. */
  mentionedBy?: { number: number; url: string };
  /** The project's own rule against a pull request for this issue, in a sentence. */
  barred?: string;
  /** Another change it has to wait for, in a sentence. */
  waits?: string;
  /** The project's own rule that this issue needs a maintainer's yes before anyone opens a pull request. */
  askFirst?: string;
};

const FIXES = /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?|address(?:e[sd])?|for|refs?)\b(?:\s+issues?)?[\s:]*((?:(?:https:\/\/github\.com\/[^\s/]+\/[^\s/]+\/issues\/|#)\d+[\s,&]*(?:and\s+)?)+)/gi;
/**
 * The issues an open pull request is for, by what its title and description
 * say. A bare "#123" is only a mention; it counts in the title, where people
 * put the issue they are fixing.
 */
export function issuesFixedBy(pr: { title: string; body: string | null }): number[] {
  const found = new Set<number>();
  const body = calmPost(pr.body).replace(/<!--[\s\S]*?-->/g, "").replace(/```[\s\S]*?```/g, "");
  for (const m of `${pr.title}\n${body}`.matchAll(FIXES)) for (const n of m[1]!.matchAll(/(?:\/|#)(\d+)/g)) found.add(Number(n[1]));
  for (const n of pr.title.matchAll(/#(\d+)/g)) found.add(Number(n[1]));
  return [...found];
}

/** The issues a pull request names in any other way: "found while testing #123", or a link to it. */
export function issuesNamedBy(pr: { title: string; body: string | null }, repo: string): number[] {
  const fixes = new Set(issuesFixedBy(pr)), named = new Set<number>();
  const body = calmPost(pr.body).replace(/<!--[\s\S]*?-->/g, "").replace(/```[\s\S]*?```/g, "");
  for (const m of body.matchAll(/(?:^|[\s([])#(\d+)\b|https:\/\/github\.com\/([^\s/]+\/[^\s/]+)\/issues\/(\d+)/g)) {
    if (m[2] && m[2].toLowerCase() !== repo.toLowerCase()) continue;
    const n = Number(m[1] ?? m[3]);
    if (!fixes.has(n)) named.add(n);
  }
  return [...named];
}

export type Attempt = { number: number; url: string; by: string };

const TRIES = /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\b(?:\s+issues?)?[\s:]*((?:(?:https:\/\/github\.com\/[^\s/]+\/[^\s/]+\/issues\/|#)\d+[\s,&]*(?:and\s+)?)+)/gi;
const PART = /\b(?:relat(?:es|ed) to|part of|partial(?:ly)?(?: (?:fix(?:es)?|address(?:es)?|for))?|towards?|(?:a |first |next |another )?step (?:for|in|of)|follow[- ]?up (?:to|for|on)|contributes to|progress on)(?:\s+issues?)?[\s:]*(?:https:\/\/github\.com\/([^\s/]+\/[^\s/]+)\/issues\/|#)(\d+)/gi;
/** Merged pull requests that say they did part of an issue. It's the best sign that a small piece is welcome there. */
export function landedOn(pulls: Parameters<typeof triedOn>[0], repo: string): Map<number, Attempt[]> {
  const out = new Map<number, Attempt[]>();
  for (const pr of [...pulls].sort((a, b) => b.number - a.number)) {
    if (!pr.html_url || !(pr.merged_at || pr.pull_request?.merged_at) || pr.user?.type === "Bot") continue;
    const said = `${pr.title ?? ""}\n${calmPost(pr.body).replace(/<!--[\s\S]*?-->/g, "").replace(/```[\s\S]*?```/g, "")}`;
    for (const n of new Set([...said.matchAll(PART)].filter((m) => !m[1] || m[1].toLowerCase() === repo.toLowerCase()).map((m) => Number(m[2])))) if (n !== pr.number) out.set(n, [...(out.get(n) ?? []), { number: pr.number, url: pr.html_url, by: pr.user?.login ?? "ghost" }]);
  }
  return out;
}

/**
 * Who already tried each issue and didn't get it merged. Reading why is the
 * fastest way to not be the next one. "Refs #12" isn't a try, and neither is
 * fixing number 12 of another project.
 */
export function triedOn(pulls: Array<{ number: number; title?: string; body?: string | null; html_url?: string; merged_at?: string | null; pull_request?: { merged_at?: string | null }; user?: { login: string; type?: string } | null }>): Map<number, Attempt[]> {
  const out = new Map<number, Attempt[]>();
  for (const pr of [...pulls].sort((a, b) => b.number - a.number)) {
    if (!pr.title || !pr.html_url || pr.merged_at || pr.pull_request?.merged_at || pr.user?.type === "Bot") continue;
    const said = `${pr.title}\n${calmPost(pr.body).replace(/<!--[\s\S]*?-->/g, "").replace(/```[\s\S]*?```/g, "")}`;
    const here = pr.html_url.split("/pull/")[0]!.toLowerCase(), numbers = new Set([...pr.title.matchAll(/#(\d+)/g)].map((m) => Number(m[1])));
    for (const m of said.matchAll(TRIES)) for (const n of m[1]!.matchAll(/(?:(https:\/\/github\.com\/[^\s/]+\/[^\s/]+)\/issues\/|#)(\d+)/gi)) if (!n[1] || n[1].toLowerCase() === here) numbers.add(Number(n[2]));
    for (const n of numbers) {
      const was = out.get(n) ?? [];
      if (n !== pr.number && !was.some((a) => a.number === pr.number)) out.set(n, [...was, { number: pr.number, url: pr.html_url, by: pr.user?.login ?? "ghost" }]);
    }
  }
  return out;
}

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
  /** What the reporter wrote where the steps go, when it's neither a list nor code. "Hard to trigger outside production." */
  told: string | null;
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
    /^(?:\w+\s+)?Traceback \(most recent call last\)/m.test(block) || // IPython puts the error's name first
    /^Sub-process traceback:|^<ipython-input-|^-+> \d+ /im.test(block) ||
    /^E\s{2,}\S/m.test(block) ||
    /\bthread '.*' panicked at\b/.test(block) ||
    /^\s+at (?:.+ \()?(?:\S+:\d+:\d+|<anonymous>|node:)/m.test(block) ||
    /^\S*\.\w+:\d+: \w*(?:Error|Exception)\b/m.test(block)
  );
}

/**
 * Code copied out of the project to show where the bug is, not something to run: it starts with where it's from
 * ("# automem/api/graph.py:241-248"), or sits under "Cause" or "Proposed fix".
 */
const FROM_FILE = /^\s*(?:\/\/|#|--|\/\*|<!--|;)?\s*(?:in |from |see )?[`"]?(?:[\w.@-]+\/)*[\w.@-]+\.\w{1,5}[`"]?(?::|#L| lines? | L)\d+(?:\s*[-–]\s*L?\d+)?\W*(?:\*\/|-->)?\s*$/i;
const EXPLAINS = /^(?:\W|\d)*(?:(?:root |likely |probable |possible |the )*causes?|(?:proposed|suggested|possible|potential|expected)\s+(?:fix|solution|change|patch|behaviou?r|result|output)|fix|solution|workaround|analysis|why (?:it|this) happens|where (?:to|the))\b/i;

/** What a tool prints about the reporter's machine. Forms ask for it, and running it does nothing. */
const MACHINE = /^(?:\W|\d)*(?:(?:system|environment|env|platform|version|package|debug)\s?(?:info(?:rmation)?|details|report)?|versions?|your environment|(?:output of )?`?(?:pip (?:freeze|list)|npm (?:ls|list)|conda (?:list|info)|[\w.]*show_versions).*|dependenc(?:y|ies)|operating system|os)\W*$/i;
const isMachine = (code: string) => /^\s*\{[\s\S]*\}\s*$/.test(code) && (code.match(/"(?:\w*_)?version"\s*:/g) ?? []).length >= 3;
/** A Python session keeps what was typed beside what came back. Only the typed lines can be run. */
const typed = (code: string) => typedIn(code) || beforeError(code);
/** A script pasted together with the error it gave: the script is what comes first. */
const beforeError = (code: string) => { const head = code.split(/^Traceback \(most recent call last\)/m); return head.length > 1 && /^(?:import|from)\s+\w/m.test(head[0]!) ? beforePrinted(head[0]!) : ""; };
/** How a line of Python can look. "Epoch 1 (loss 0.3)" and "[1. 2. 3.]" can't be run. */
const PYTHON = /^(?:[@#"')\]}]|(?:import|from|def|class|if|elif|else|for|while|with|try|except|finally|return|raise|assert|async|await|print|del|global|nonlocal|pass|break|continue|yield|match|case)\b|\(.*\)\.\w+\(|(?!(?:tensor|array)\()[A-Za-z_][\w.]*(?:\(|\[|\s*:[^=\n]+=)|[A-Za-z_][\w.[\]'"]*(?:\s*,\s*\*?[A-Za-z_][\w.]*)*\s*(?:[-+*/%|&^@]|\/\/|\*\*|<<|>>)?=(?!=))/;
/** A last line can be only a value, and still be the one that fails: "x.missing", "1/0". */
const VALUE = /^(?:[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)+|[\w.()[\]'"]+(?:\s*(?:\*\*|\/\/|[+*/%@]|[<>=!]=|[<>]|\s-\s)\s*[\w.()[\]'"]+)+)(?:\s+#.*)?$/;
/** What a script printed comes after its last line of code, and would stop it from running. */
const beforePrinted = (script: string) => { const lines = script.trimEnd().split("\n"); const isCode = (l: string) => PYTHON.test(l) || VALUE.test(l); while (lines.length && !isCode(lines.at(-1)!.trim())) lines.pop(); return lines.join("\n").trim(); };
const typedIn = (code: string) => code.split("\n").filter((l) => /^(?:>>>|\.\.\.)(?: |$)/.test(l)).map((l) => l.slice(4)).join("\n").trim();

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
  const stepsText = section(body, "steps to reproduce|reproduction|to reproduce|repro|how to reproduce|minimal reproduction|steps");
  const blocks = [...body.matchAll(/```([^\n]*)\n([\s\S]*?)```/g)].map((m) => {
    const code = m[2]!.trim(), before = body.slice(0, m.index).trimEnd().split("\n").pop() ?? "";
    // "Output on main:" and then a block with no language: that's what it printed, whatever it looks like.
    // The same goes for one under "Observed schema" or "Logs".
    const under = [...body.slice(0, m.index).matchAll(/^\s{0,3}(?:#{1,6}\s+|\*\*)([^\n]+)/gm)].pop()?.[1] ?? "";
    const printed = isProgramOutput(code) || (!m[1]!.trim() && /^(?:\W|\d)*(?:observed|actual|current|output|logs?|stack ?trace|error|what happen)/i.test(under)) || (!m[1]!.trim() && /\b(?:output|prints?|printed|result|logs?)\b[^\n]*:\W*$/i.test(before));
    const first = Boolean(stepsText?.includes(code));
    const machine = !first && (isMachine(code) || MACHINE.test(under));
    const quoted = FROM_FILE.test(code.split("\n")[0]!) || (!first && EXPLAINS.test(under));
    return { code, printed, quoted, first, machine };
  }).filter((b) => b.code && !b.machine);
  const outputs = blocks.filter((b) => b.printed && !b.quoted).map((b) => b.code);
  // The one under "Reproduction" is the one to run, even when others come before it.
  const codeBlocks = blocks.map((b) => (b.printed && typed(b.code) ? { ...b, code: typed(b.code), printed: false } : b)).filter((b) => !b.printed && !b.quoted).sort((a, b) => Number(b.first) - Number(a.first)).map((b) => b.code);
  const steps = stepsText
    ? stepsText
        // A manifest's "- name: hello" is a list item too, and nobody can follow it as a step.
        .replace(/```[\s\S]*?(?:```|$)/g, "")
        .split("\n")
        .map((l) => l.match(/^\s*(?:\d+[.)]|[-*])\s+(.+)/)?.[1]?.trim())
        .filter((s): s is string => Boolean(s))
    : [];
  const words = stepsText?.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() ?? "";
  const told = !steps.length && !stepsText?.includes("```") && words.length >= 20 && !/^_?no response_?$/i.test(words) ? words : null;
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
  // Forms with one "Description" box get both in a sentence: "I expected it to call the tool, but it didn't."
  const prose = body.replace(/```[\s\S]*?```/g, " ");
  const expected = section(body, "expected(?: behaviou?r| result| output)?") ?? /\b(?:I|we)(?:'d| would)? (?:have )?expect(?:ed)?\b(?=[:*]*\s+\w)[^\n]{15,}?(?:[.!](?=\s|$)|$)/im.exec(prose)?.[0] ?? null;
  const actual = section(body, "actual(?: behaviou?r| result| output)?|current behaviou?r|what happened|observed") ?? outputs.find((o) => !isProgramOutput(o)) ?? null;
  const environment = [
    ...body.matchAll(/^\s*[-*]?\s*(?:\*\*)?((?:os|platform|node|python|rust|go|java|browser|version|[\w.-]+ version)(?:\*\*)?\s*[:=]\s*[^\n]{1,80})/gim),
  ].map((m) => m[1]!.replace(/\*\*/g, "").trim());
  if (!environment.length) environment.push(...versionsInProse(body.replace(/```[\s\S]*?```/g, " ")));

  const missing: string[] = [];
  if (!steps.length && !codeBlocks.length && !(told && /https?:\/\//.test(told))) missing.push("steps or a code snippet that triggers the problem");
  if (!expected) missing.push("what the reporter expected to happen");
  if (!actual && !errorLines.size) missing.push("what actually happened (an error message or wrong output)");
  if (!environment.length) missing.push("versions (the library, runtime and OS)");
  return { steps, told, codeBlocks, outputs, errors: [...errorLines], expected, actual, environment, missing };
}

// ---------- issue features ----------

/**
 * What kind of work an issue asks for. People say so in the title's tag
 * ("[Feature]", "DOC:") before a word further on can mislead: "[Feature]
 * Optional portable Edit regression traces" is not a regression.
 */
/** "try" is a task to run something and say what happened, with no code to change. */
export type IssueKind = "bug" | "feature" | "docs" | "try" | "question" | "unclear";
const TAG = (names: string) => new RegExp(String.raw`^[^\w\[(]*(?:[\[(](?:[^\])]*\W)?(?:${names})\b[^\])]*[\])]|(?:${names})(?:\([^)]*\))?\s*[:/])`, "i");
const TITLE_KIND: Array<[RegExp, IssueKind]> = [
  [TAG("bug|regression|crash"), "bug"],
  [TAG("feature|feat|enhancement|enh|proposal|rfc|request|suggestion|idea|roadmap"), "feature"],
  [/\bfeature[ -]request\b|^\W*roadmap\b/i, "feature"],
  [TAG("docs?|documentation"), "docs"],
  [TAG("question|help|support|discussion|q"), "question"],
];
const FEATURE_LABEL = /\b(?:feature|enhancement|proposal|rfc|new[ -]feature)\b/i;
const DOCS_LABEL = /\b(?:docs?|documentation)\b/i;

const BUG_LABEL = /\b(bug|defect|regression|crash|error|broken)\b/i;
export const FRIENDLY_LABEL = /good[ -]first[ -]issue|help[ -]wanted|beginner|easy|starter|contributions? welcome|up[ -]for[ -]grabs/i;
/** Set aside for someone new. "Help wanted" isn't: it often marks the hard ones nobody has got to. */
const BEGINNER_LABEL = /good[ -]first[ -]issue|first[ -]timers?|beginner|newcomer|\beasy\b|starter/i;
const HARD_LABEL = /\b(?:hard|expert|advanced|complex|difficult)\b/i;
const BLOCKED_LABEL = /\b(wontfix|won't fix|invalid|duplicate|question|discussion|needs[ -]design|blocked|on[ -]hold|stale)\b/i;
const LINKED_FIX = /(?<!\b(?:not|isn't|wasn't|never) )\b(?:fixed|closed|resolved|addressed) (?:(?:on|in) (?:\w+ ){0,2}?)?(?:by|in|via) (?:#\d+|https:\/\/github\.com\/\S+\/pull\/\d+)|\bopened (?:a )?(?:pr|pull request)\b/i;

/**
 * "The fix was added in #894 and shipped in 2026.6.0. Could you test?" The issue
 * stays open until the reporter answers, so it looks free when the work is done.
 * Written from what maintainers of seven projects actually wrote, with the
 * look-alikes kept out: a test that "was added in" a commit, a user who "fixed
 * this by" changing their config, a fix that "will be in" a later version.
 */
const VERSION = String.raw`\bv?\d+\.\d+(?:\.\d+)*(?:[-.]?(?:rc|beta|alpha|dev|preview|post)?[-.]?\d+)?\b`;
const SHIPPED = new RegExp([
  String.raw`\b(?:fix(?:ed)?|resolved|addressed)\b[^\n]{0,90}?\b(?:in|with|since|on|to)\b[^\n]{0,50}?(?:${VERSION}|\b(?:main|master|dev(?:elop)?)\b)`,
  String.raw`\b(?:released|shipped|landed|available) (?:in|with|since) [^\n]{0,30}?${VERSION}`,
  String.raw`\b(?:fixed|resolved) (?:in|by|with) (?:commit )?(?:https:\/\/github\.com\/\S+\/commit\/)?[0-9a-f]{7,40}\b`,
  String.raw`\b(?:please )?(?:upgrade|update) to [^\n]{0,40}?${VERSION}`,
  String.raw`\b(?:could|can|would) you (?:please )?(?:test|try|retest|re-test|check|confirm|verify)\b[^\n]{0,60}?${VERSION}`,
].join("|"), "i");
const NOT_YET = /\b(?:not|never|cannot|will|would|plan(?:ned|ning)?|hope(?:fully)?|should we|once|when|until|if)\b|n't\b/i;
const STILL_BROKEN = /\bstill (?:happen|occur|fail|see|get|broke|reproduc|an issue|the same|not (?:fixed|working))|\b(?:does(?:n't| not)|did(?:n't| not)) (?:fix|help|solve)|\breopen/i;

/** The maintainer's sentence saying this is already fixed, unless someone came back later to say it isn't. */
export function shippedFix(issue: Pick<ScoutIssue, "commentBodies" | "byMaintainer">): string | null {
  const bodies = issue.commentBodies ?? [];
  for (let i = bodies.length - 1; i >= 0; i--) {
    const body = bodies[i]!.replace(/```[\s\S]*?```/g, " ").replace(/^>.*$/gm, " ");
    if (STILL_BROKEN.test(body)) return null;
    if (!issue.byMaintainer?.[i]) continue;
    // A wrapped line isn't the end of a sentence; a full stop inside 2026.6.0 isn't either.
    const said = body.replace(/\n(?!\s*\n)/g, " ").split(/(?<=[.!?:])\s+|\n+/).find((s) => SHIPPED.test(s) && !NOT_YET.test(s));
    if (said) { const quote = said.trim().replace(/\s+/g, " "); return quote.length > 280 ? `${quote.slice(0, 279).trimEnd()}…` : quote; }
  }
  return null;
}

const CHECKED = new RegExp([
  String.raw`\b(?:no longer (?:reproduces?|happens?|occurs?|fails?)|(?:can't|cannot|can not|couldn't|could not|unable to|not able to|no longer able to) reproduce)\b[^\n]{0,60}\b(?:on|in|with) (?:(?:[A-Z]\w+ )?v?\d+(?:\.\d+)*(?! \w)|(?:the )?(?:latest|current|main|master)\b)`,
  String.raw`\b(?:no longer|doesn't|does not) (?:reproduces?|happens?|occurs?|fails?|crash(?:es)?)(?: anymore| any more)?\b[^\n]{0,60}\b(?:on|in|with|since|after) (?:${VERSION}|(?:the )?(?:latest|current|main|master)\b|[0-9a-f]{7,40}\b)`,
  String.raw`\b(?:since|as of|after) (?:commit )?[0-9a-f]{7,40}\b[^\n]{0,160}\b(?:works?|filters?|returns?|passes|handles?|fixed|resolved|verified)\b`,
  String.raw`\b(?:seems?|appears?|looks?) (?:to (?:be|have been) )?(?:already )?(?:fixed|resolved)\b[^\n]{0,40}\b(?:on|in|by|since) (?:#\d+|${VERSION}|(?:the )?(?:latest|main|master)\b|[0-9a-f]{7,40}\b)`,
].join("|"), "i");
/** Somebody who isn't a maintainer ran it and says it's gone. Worth running yourself before starting, not a verdict. */
export function saidGone(issue: Pick<ScoutIssue, "commentBodies">): string | null {
  const bodies = issue.commentBodies ?? [];
  for (let i = bodies.length - 1; i >= 0; i--) {
    const body = bodies[i]!.replace(/```[\s\S]*?```/g, " ").replace(/^>.*$/gm, " ").replace(/\[([^\]\n]+)\]\([^)\s]*\)/g, "$1").replace(/https:\/\/github\.com\/\S+\/commit\//g, "").replace(/[\u2018\u2019]/g, "'");
    if (STILL_BROKEN.test(body) || /(?<!not )\b(?:can|able to) reproduce\b/i.test(body)) return null;
    const said = body.replace(/\n(?!\s*\n)/g, " ").split(/(?<=[.!?])\s+|\n+/).find((s) => CHECKED.test(s) && !/\b(?:if|until|unless|should|would|whether|broken?|breaks?|regress\w*|stopped|errors?)\b|\?\s*$/i.test(s));
    if (said) { const quote = said.trim().replace(/\s+/g, " "); return quote.length > 240 ? `${quote.slice(0, 239).trimEnd()}…` : quote; }
  }
  return null;
}

/**
 * "We have removed it from dependencies", "won't fix": the thing the issue asks for is going, or isn't wanted. Found by
 * the first person who tried this on Feast: #5087 looked free, and a maintainer had said in July that the library was out.
 */
const GONE = new RegExp([
  // What "we removed" names has to be the thing itself: a maintainer also removes a warning, a fallback, a test.
  String.raw`\bwe(?:'ve| have|'re| are|'ll| will)? (?:just |already |now |been |also |planning to |going to |plan to )*(?:deprecat(?:e|ed|ing)|remov(?:e|ed|ing)|drop(?:ped|ping)?|phas(?:e|ed|ing) out) (?:it|this|that|(?:the )?support)\b`,
  String.raw`\b(?:it|this|that)(?:'s| is| was| has been| will be|'ll be) (?:now |being |already |going to be )*(?:deprecated|removed|dropped|sunset(?:ted)?|phased out)\b`,
  String.raw`\bno (?:longer|more) (?:be )?(?:needed|need|using|use|used|supported|support|supporting|dependent|depend|depending|relevant|planned|maintained|maintain|necessary|applicable|applies|apply)\b`,
  String.raw`\b(?:won't|will not|(?:not|n't) (?:going|plan(?:ning)?) to) (?:be )?(?:fix(?:ed|ing)?|support(?:ed|ing)?|implement(?:ed|ing)?|accept(?:ed|ing)?|merg(?:e|ed|ing)|add(?:ed|ing)?|do(?:ing)?) (?:this|that|it)\b|\bwon't[- ]?fix\b|\b(?:is|as) (?:not planned|out of scope|working as intended)\b`,
].join("|"), "i");
/** Taking a label or a person off isn't taking the feature out, and a question or an "if" isn't a decision. */
const NOT_GONE = /\b(?:label|assign\w*|milestone|comment|tag|stale|unless|if|once|until|whether|should we|could we|maybe|might|workaround|temporar\w*)\b|\?\s*$/i;
const WANTED = /\b(?:go ahead|feel free|assigned (?:it |this )?to you|(?:PRs?|pull requests?|contributions?|help) (?:is |are )?(?:very |always )?welcome|happy to (?:review|accept|merge)|all yours|still (?:want|need|relevant|valid)|would be (?:great|nice|good))\b/i;

/** The maintainer's sentence saying it, unless a maintainer has since asked for it again. */
export function goingAway(issue: Pick<ScoutIssue, "commentBodies" | "byMaintainer">): string | null {
  const bodies = issue.commentBodies ?? [];
  for (let i = bodies.length - 1; i >= 0; i--) {
    if (!issue.byMaintainer?.[i]) continue;
    const body = bodies[i]!.replace(/```[\s\S]*?```/g, " ").replace(/^>.*$/gm, " ");
    if (WANTED.test(body)) return null;
    const said = body.replace(/\n(?!\s*\n)/g, " ").split(/(?<=[.!?:])\s+|\n+/).find((s) => GONE.test(s) && !NOT_GONE.test(s));
    if (said) { const quote = said.trim().replace(/\s+/g, " "); return quote.length > 280 ? `${quote.slice(0, 279).trimEnd()}…` : quote; }
  }
  return null;
}

/** "I have a fix and can open a PR". A ticked box counts; an unticked one in a template doesn't. */
const OFFERS = new RegExp([
  // "I have a small fix with tests", "I already have a tested patch"
  String.raw`\bI(?:'ve| have)(?: already)?(?: got)? an? (?:(?:working|tested|small|local|simple|ready|potential|one-line|minimal|candidate) )*(?:fix|patch|PR)\b`,
  // "I can open a PR", "I'd be happy to submit a fix", "Happy to send a PR"
  String.raw`(?:\bI(?:'m| am)? ?(?:can|will|'ll|(?:happy|willing|glad) to)|\bI(?:'d| would) (?:also )?(?:be (?:happy|willing|glad)|like|love) to|(?:^|[.!?]\s+|[-*]\s+(?:\[x\]\s*)?)(?:Happy|Willing|Glad) to) (?:also )?(?:open|submit|send|create|make|raise|provide|contribute|implement|work on) (?:(?:a|the|this|small|focused|quick) )*(?:PR|pull request|fix|patch)\b`,
  String.raw`\bI(?:'m| am) interested in (?:contributing|submitting|working on|providing) (?:a |the )?(?:PR|pull request|fix|patch)\b`,
  // "I'd like to fix all of the above in one PR"
  String.raw`\bI(?:'d| would) (?:also )?(?:be (?:happy|willing|glad)|like|love) to (?:fix|implement|address) (?:this|it|that|these|them|both|all)\b`,
].join("|"), "i");
/** An issue form's own question about it, answered yes: "Would you like to implement a fix?" then "Yes". */
const ASKED = /^#+[^\n]{0,120}\b(?:you|willing)\b[^\n]{0,120}\b(?:fix|PR|pull request|patch|contribut\w*|implement\w*)\b[^\n]*\n\s*(?:- \[x\]\s*)?yes\b/im;
const offersFix = (body: string | null) => { const said = (body ?? "").replace(/<!--[\s\S]*?-->/g, "").replace(/\u2019/g, "'"); return ASKED.test(said) || said.split("\n").some((l) => OFFERS.test(l.trim()) && !/^\s*[-*]\s*\[ \]/.test(l)); };

/**
 * The reporter already has the fix written, or asked to be given the issue: "I have a fix with tests ready",
 * "I'm taking this one", "Could you assign this issue to me?". It looks free, since nobody is assigned yet.
 */
const HAS_IT = [
  /\bI(?:'ve| have) (?:already )?(?:got )?(?:a |the )?(?:(?:tested|working|local|small|complete) )*(?:fix|patch|branch|PR)\b[^.!?\n]{0,40}\b(?:ready|with (?:a )?(?:regression )?tests?|and tests?|tested)\b/i,
  /\bI(?:'ve| have) (?:already )?(?:got )?(?:a |the )?(?:(?:small|complete|local) )*tested (?:fix|patch)\b/i,
  /\bI(?:'m| am) (?:already |currently )?(?:fixing|taking) this\b(?! (?:error|as|with a grain|from|into|to mean|approach))/i,
  /\bI have this working\b/i,
  /\b(?:fix|patch) (?:is )?attached\b|\battached (?:a |the )?patch\b/i,
];
export function reporterHasIt(body: string | null): string | null {
  const text = (body ?? "").replace(/```[\s\S]*?```/g, " ").replace(/<!--[\s\S]*?-->/g, " ").replace(/[\u2018\u2019]/g, "'").replace(/["\u201c][^"\u201d\n]{1,80}["\u201d]/g, " ").replace(/^\s*(?:>|[-*]\s*\[ \]).*$/gm, "\n");
  const said = text.replace(/\n(?!\s*\n|\s*[-*#\d])/g, " ").split(/(?<=[.!?])\s+|\n+/).find((t) => HAS_IT.some((re) => re.test(t)) || asksForIt(t));
  if (!said) return null;
  const quote = said.replace(/^[\s*#-]+/, "").trim().replace(/\s+/g, " ");
  return quote.length > 200 ? `${quote.slice(0, 199).trimEnd()}…` : quote;
}

/** "#746 changes the same function, so please start after it merges": the issue itself says it isn't time yet. */
const LATER = /\b(?:start|begin|do this|work on this|pick this up|land this)\b[^.\n]{0,30}\b(?:after|once|when)\b[^.\n]{0,50}\b(?:merges?|merged|lands?|landed)\b|\bwait (?:for|until) [^.\n]{0,40}\b(?:to )?(?:lands?|landed|merges?|merged)\b|\b(?:blocked|waiting) (?:by|on) (?:PR )?#\d+|\bwill be (?:fixed|resolved|solved|closed|done|gone) (?:when|once|after|by|in|with)\b[^.\n]{0,40}#\d+/i;
/** What it waits for, when that's still open. `open` has the numbers of the project's open issues and pull requests. */
export function waitsFor(issue: Pick<ScoutIssue, "number" | "body">, open: ReadonlySet<number>): string | null {
  const text = (issue.body ?? "").replace(/```[\s\S]*?```/g, " ").replace(/<!--[\s\S]*?-->/g, " ");
  for (const block of text.split(/\n\s*\n|\n(?=\s*[-*] )/)) {
    const said = block.replace(/\s+/g, " ").split(/(?<=[.!?])\s+(?=[A-Z#])/).find((t) => LATER.test(t));
    if (!said) continue;
    // The number is in the sentence, or in the one before it.
    const on = [...(/#\d/.test(said) ? said : block).matchAll(/#(\d+)\b/g)].map((m) => Number(m[1])).find((n) => n !== issue.number && open.has(n));
    if (on) return `It has to wait for #${on}, which is still open. The issue says: “${said.replace(/^[\s*-]+/, "").trim().slice(0, 240)}”`;
  }
  return null;
}

/** An issue that only lists other issues: "[Epic] ...", "Linux support (epic)", "Tracking issue for ...", "Meta Issue for ...". */
const UMBRELLA = /^\W*(?:epic|umbrella|tracking(?: issue)?)\s*[\]):|–-]|^\W*(?:tracking|meta)[ -]issue\b|^\W*\[meta\]|[([]\s*(?:epic|umbrella|tracking issue)\s*[)\]]\s*$/i;
/** "Start here with good first contributions": a list of tasks for newcomers, pinned at the top. */
const SCOPE = /^\w+(?:\([^)]*\))?!?:\s*/;
const INDEX = /^\W*(?:start here(?=\s*(?:[:|–—(-]|with\b|$))|(?:list of |a list of )?good first (?:issues|contributions|tasks)|(?:contributor|contribution) (?:guide|index|board|roadmap)|roadmap)(?![\w'])/i;
const UMBRELLA_LABEL = /^(?:[\w-]+[/:]\s*)?(?:epic|umbrella|(?:tracking|meta)(?:[ -]issue)?)(?:\s*\/.*)?$/i;
/** What a scanner or an update bot files. Bots also file real beginner issues, so the title has to say so too. */
const ROBOT = /^dependency dashboard\b|\bCVE-\d{4}-\d+|\bvulnerabilit(?:y|ies) (?:detected|found|report)|\bsecurity (?:alert|scan)\b/i;
/** Why there's nothing here for one person to pick up, or nothing. */
export function notOneTask(issue: Pick<ScoutIssue, "title" | "labels" | "author">): string | null {
  // "docs(contributing): start here with good first contributions" is still an index.
  const title = issue.title.replace(SCOPE, "");
  if (UMBRELLA.test(title) || UMBRELLA.test(issue.title) || INDEX.test(title) || issue.labels.some((l) => UMBRELLA_LABEL.test(l))) return "It collects smaller issues rather than being one. Open it to find a piece nobody has taken.";
  return /\[bot\]$/.test(issue.author) && ROBOT.test(issue.title) ? "A scanner filed this, not a person. Maintainers usually handle these themselves." : null;
}

export function issueKind(issue: Pick<ScoutIssue, "title" | "labels">): IssueKind {
  const said = TITLE_KIND.find(([re]) => re.test(issue.title))?.[1];
  if (said) return said;
  // One label at a time: "bug" on one and "enhancement" on another is a bug someone also wants improved.
  if (issue.labels.some((l) => BUG_LABEL.test(l))) return "bug";
  if (issue.labels.some((l) => FEATURE_LABEL.test(l))) return "feature";
  if (/\b(bug|crash(?:es|ed)?|regression|throws|fails?|broken|incorrect|wrong)\b/i.test(issue.title)) return "bug";
  return issue.labels.some((l) => DOCS_LABEL.test(l)) ? "docs" : "unclear";
}

/** The title without the tag that says what kind of issue it is, so "[Feature]" can't match feature_request.md. */
const plainTitle = (title: string) => TITLE_KIND.reduce((t, [re]) => t.replace(re, ""), title).trim() || title;

const TRY_TITLE = /^(?:\w+(?:\([^)]*\))?:\s*)?(?:try|test|verify|run|check)\b.*\b(?:real|live|physical)\s+(?:[\w.-]+\s+){0,4}?(?:sessions?|machines?|devices?|computers?|phones?|exports?|accounts?|clusters?|hardware|tool calls?)\b/i;
const NO_CODE = /\bno code (?:changes? )?(?:is |are )?(?:needed|required|necessary)\b/i;
/** Does it ask for someone who has the machine, the account or the app, and not for a change? */
export const asksToTry = (issue: Pick<ScoutIssue, "title" | "body">) => TRY_TITLE.test(issue.title) || NO_CODE.test((issue.body ?? "").slice(0, 3000));

export type IssueFeatures = {
  kind: IssueKind;
  isBug: boolean;
  friendlyLabel: boolean;
  blocked: boolean;
  claimed: boolean;
  /** What the thread says about who has it, live or long quiet. */
  taker: string | null;
  /** How many people asked for it and never finished. */
  askers: number;
  likelyHasFix: boolean;
  /** A maintainer's own words that the fix has shipped; the issue is only waiting for a reply. */
  shipped: string | null;
  /** Somebody else's words that it no longer happens. */
  checked: string | null;
  /** A maintainer's own words that this is being removed or isn't wanted. */
  going: string | null;
  /** The reporter says they have a fix, or will send one. */
  reporterOffers: boolean;
  /** The reporter's own words that the fix is written or theirs to do. */
  reporterHas: string | null;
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
  const kind = asksToTry(issue) ? "try" : issueKind(issue);
  const thread = (issue.commentBodies ?? []).map((body, i) => ({ body, author: issue.commentAuthors?.[i], at: issue.commentDates?.[i], maintainer: issue.byMaintainer?.[i] }));
  const claims = claimsOn(thread, now), taker = whoHasIt(claims);
  return {
    kind,
    isBug: kind === "bug",
    friendlyLabel: FRIENDLY_LABEL.test(labels),
    blocked: BLOCKED_LABEL.test(labels),
    claimed: issue.assignees.length > 0 || Boolean(taker?.held),
    taker: taker?.say ?? null,
    askers: claims.length,
    reporterHas: reporterHasIt(issue.body),
    reporterOffers: offersFix(issue.body) || thread.some((c) => c.author === issue.author && offersFix(c.body)),
    likelyHasFix: LINKED_FIX.test(comments) || LINKED_FIX.test(text),
    shipped: shippedFix(issue),
    checked: saidGone(issue),
    going: goingAway(issue),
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
  reasons: Reason[];
  pickable: boolean;
};
/** `about` is the question it answers: can I take it, does it suit me, or what is the work like. */
export type Reason = { sign: "+" | "-"; text: string; about: "free" | "fit" | "work" };

/**
 * Rank issues for one contributor. `repoLanguages` is the repository's own
 * language mix (GitHub /languages), used to judge whether the person's
 * languages are the ones this repo's fixes are written in.
 */
/** "No response to the vulnerability I reported": labelled a bug, with no code in it to fix. */
const REPORTING = /\b(?:security|vulnerabilit(?:y|ies))\b.*\b(?:reports?|reported|disclosures?|submitted|contact|policy)\b|\breport(?:ing)? (?:a |of )?(?:security|vulnerabilit)/i;

const SAME = [["docs", "doc", "documentation"], ["perf", "performance", "slow", "speed"], ["tests", "test", "testing"], ["types", "typing", "typed"], ["a11y", "accessibility"], ["i18n", "translation", "localization"], ["ci", "build"], ["windows", "win32"], ["macos", "mac", "osx"]];
export function rankIssues(
  issues: ScoutIssue[],
  profile: ContributorProfile | null,
  repoLanguages: Record<string, number>,
  now = new Date(),
  /** Someone's first contribution: issues set aside for newcomers come first. */
  first = false,
  /** What they said they'd like to work on: "typing, windows". */
  likes = "",
): ScoredIssue[] {
  const personLang = normalise(profile?.languages ?? {});
  const repoLang = normalise(repoLanguages);
  const languageFit = Object.keys(repoLang).reduce((s, l) => s + Math.min(repoLang[l]!, personLang[l] ?? 0), 0);
  const topRepoLang = Object.entries(repoLang).sort((a, b) => b[1] - a[1])[0]?.[0];

  // Topic fit: BM25 of each issue against everything the person has shipped.
  const history = profile?.mergedPrTitles ?? [];
  const historyIndex = history.length ? new BM25Index(history.map((t, i) => ({ id: String(i), text: t }))) : null;
  const newcomer = first || (profile !== null && profile.mergedPrCount < 3);
  const experience = Math.min(1, (profile?.mergedPrCount ?? 0) / 20);

  // People type "docs" and the label says "Documentation".
  const liked = [...new Set(contentTokens(likes))].slice(0, 12), means = (w: string) => SAME.find((s) => s.some((x) => contentTokens(x).includes(w)))?.flatMap((x) => contentTokens(x)) ?? [w];
  const scored = issues.map((issue): ScoredIssue => {
    const f = issueFeatures(issue, now);
    const reasons: ScoredIssue["reasons"] = [];
    let score = 0;

    if (f.isBug) {
      score += 1.0;
      reasons.push({ sign: "+", text: "It's a bug, so a reproduction and a test can prove the fix.", about: "work" });
    }
    if (f.kind === "feature") {
      score -= newcomer ? 1 : 0.4;
      reasons.push({ sign: "-", text: "It asks for something new. Check in the thread that a maintainer wants it before you build it.", about: "work" });
    } else if (f.kind === "try") {
      // Good to do, but it isn't the pull request most people come here for, and only some can do it.
      score -= 1;
      reasons.push({ sign: "-", text: "It asks you to try something and report what happens, not to change code. Read what it needs first: a certain machine, account or app.", about: "work" });
    } else if (f.kind === "docs") {
      score += newcomer ? 0.8 : 0.3;
      reasons.push({ sign: "+", text: "It's about the docs, so you can fix it without learning the whole codebase.", about: "work" });
    }
    if (f.friendlyLabel) {
      // Someone new gains most from an issue the maintainers set aside for them.
      const beginner = issue.labels.some((l) => BEGINNER_LABEL.test(l));
      score += (newcomer && beginner ? 1.6 : 0.8) * (1 - experience);
      reasons.push({ sign: "+", text: `Labelled ${issue.labels.find((l) => BEGINNER_LABEL.test(l)) ?? issue.labels.find((l) => FRIENDLY_LABEL.test(l))}, so maintainers expect outside help.`, about: "work" });
    }
    if (newcomer && issue.labels.some((l) => HARD_LABEL.test(l))) {
      score -= 2;
      reasons.push({ sign: "-", text: `Labelled ${issue.labels.find((l) => HARD_LABEL.test(l))}; not one to start with.`, about: "work" });
    }
    // Steps and versions are what a bug report needs; a request or a docs fix isn't worse for lacking them.
    const reproduces = f.kind === "bug" || f.kind === "unclear";
    score += 1.2 * (reproduces ? f.reproQuality : 0.5);
    if (reproduces && f.reproQuality >= 0.75) reasons.push({ sign: "+", text: "The report already has enough to reproduce it.", about: "work" });
    else if (reproduces && f.repro.missing.length) reasons.push({ sign: "-", text: `The report is missing ${f.repro.missing[0]}.`, about: "work" });

    if (liked.length) {
      const named = new Set(contentTokens(`${issue.title} ${issue.labels.join(" ")}`)), spoken = new Set(contentTokens((issue.body ?? "").slice(0, 4000)));
      // "A type extension" isn't about typing. The word alone counts only in a label, or beside one that settles it.
      if (!/\b(?:types|typing|typed)\b|\btype[- ](?:hint|annotation|check|stub)|mypy|pyright/i.test(`${issue.title} ${issue.labels.join(" ")}`)) { named.delete("type"); }
      const strong = liked.filter((w) => means(w).some((x) => named.has(x))), weak = liked.filter((w) => !strong.includes(w) && spoken.has(w));
      score += Math.min(4, 3 * strong.length + 0.7 * weak.length);
      const own = (w: string) => likes.split(/[^\w#+.-]+/).find((x) => contentTokens(x).includes(w)) ?? w;
      if (strong.length || weak.length) reasons.push({ sign: "+", text: `You asked for ${(strong.length ? strong : weak).slice(0, 3).map((w) => `“${own(w)}”`).join(" and ")}, and ${strong.length ? "its title or labels say so" : "the report mentions it"}.`, about: "fit" });
    }
    if (profile) {
      score += 1.5 * languageFit;
      if (topRepoLang && (personLang[topRepoLang] ?? 0) > 0.05) {
        reasons.push({ sign: "+", text: `Most of this repo is ${topRepoLang}, which you write regularly.`, about: "fit" });
      } else if (topRepoLang) {
        reasons.push({ sign: "-", text: `Most of this repo is ${topRepoLang}, which isn't in your recent work.`, about: "fit" });
      }
      if (historyIndex) {
        const hits = historyIndex.search(`${issue.title} ${issue.labels.join(" ")}`, 1);
        const top = hits[0];
        if (top && top.score > 2) {
          score += Math.min(1.2, top.score / 6);
          reasons.push({ sign: "+", text: `Close to work you've merged before: "${history[Number(top.id)]}".`, about: "fit" });
        }
      }
    }

    // Freshness: a recent report is likely still real; a long-idle one may be dead.
    if (f.idleDays <= 30) score += 0.4;
    else if (f.idleDays > 365) {
      // A report nobody has touched in years is often fixed or no longer wanted, which someone new can't tell.
      score -= newcomer ? 1.8 : 0.6;
      reasons.push({ sign: "-", text: `No activity for ${f.idleDays} days; check it still reproduces on main.`, about: "work" });
    }
    // Some discussion means maintainers care; a long thread means it's contested.
    if (issue.comments >= 1 && issue.comments <= 8) score += 0.3;
    if (issue.comments > 20) {
      score -= 0.5;
      reasons.push({ sign: "-", text: `${issue.comments} comments: likely contested or design-heavy.`, about: "work" });
    }

    if (f.reporterOffers && !f.reporterHas && !issue.openFix) {
      score -= 0.8;
      reasons.push({ sign: "-", text: "The reporter says they can send the fix themselves; ask in the thread before you start.", about: "free" });
    }

    let pickable = true;
    // What holds it up is said before what's good about it.
    const blockers: ScoredIssue["reasons"] = [];
    if (f.claimed) {
      pickable = false;
      blockers.push({ sign: "-", text: issue.assignees.length ? `Assigned to ${issue.assignees.join(", ")}.` : f.taker!, about: "free" });
    } else if (f.taker) {
      // Five people asking and nobody finishing says it's harder than it looks, or that somebody still is on it.
      score -= 0.3 * Math.min(4, f.askers) + (f.askers > 2 ? 0.8 : 0);
      reasons.push({ sign: "-", text: f.taker, about: "free" });
    }
    if (REPORTING.test(issue.title)) {
      score -= 2;
      reasons.push({ sign: "-", text: "It's about how a security report is handled, which only the maintainers can change.", about: "work" });
    }
    if (issue.openFix) {
      pickable = false;
      blockers.push({ sign: "-", text: issue.openFix.count > 1 ? `${issue.openFix.count} pull requests are already open for it, the newest #${issue.openFix.number}. Testing one of those helps more than another fix.` : `Pull request #${issue.openFix.number} is already open for it. Reviewing or testing that one helps more than a second fix.`, about: "free" });
    } else if (f.shipped) {
      pickable = false;
      blockers.push({ sign: "-", text: `A maintainer says it's already fixed: “${f.shipped}” Testing that on your machine and saying what you see is the help it needs.`, about: "free" });
    } else if (f.going) {
      pickable = false;
      blockers.push({ sign: "-", text: `A maintainer says this is going away or isn't wanted: “${f.going}” Ask in the thread if there is still something to do.`, about: "free" });
    } else if (f.likelyHasFix) {
      pickable = false;
      blockers.push({ sign: "-", text: "The thread points at a pull request that may already fix it.", about: "free" });
    }
    if (f.checked && !f.shipped && !issue.openFix) {
      score -= 2;
      blockers.push({ sign: "-", text: `Somebody in the thread checked and says it's gone: “${f.checked}” Run it yourself first. If they're right, saying so in the thread is the help it needs.`, about: "free" });
    }
    if (f.reporterHas && !issue.openFix && !f.shipped) {
      const quiet = f.idleDays > CLAIM_DAYS;
      if (quiet) score -= 0.8; else pickable = false;
      blockers.push({ sign: "-", text: quiet ? `The person who reported it said “${f.reporterHas}”, and it's been quiet for ${f.idleDays} days. Ask in the thread if it's free.` : `The person who reported it is already on it: “${f.reporterHas}” Offer to test their fix instead.`, about: "free" });
    }
    if (issue.tried?.length && !issue.openFix) {
      const people = new Set(issue.tried.map((a) => a.by)).size, last = issue.tried.slice(0, 3).map((a) => `#${a.number}`);
      score -= people > 1 ? 1 : 0.5;
      // Said among what holds it up: where maintainers label slop, much of it is one more try at an issue like this.
      blockers.push({ sign: "-", text: `${people > 1 ? `${people} people have` : "Someone has"} tried this and it wasn't merged. Before you start, read why ${last.length > 1 ? `${last.slice(0, -1).join(", ")} and ${last.at(-1)} were` : `${last[0]} was`} closed.`, about: "free" });
    }
    if (issue.landed?.length && !issue.openFix) {
      const [l] = issue.landed;
      reasons.push({ sign: "+", text: `#${l!.number} by ${l!.by} did part of this and was merged${issue.landed.length > 1 ? `, and so were ${issue.landed.length - 1} more` : ""}. See what is left, and send one small piece like that one.`, about: "free" });
    }
    if (issue.mentionedBy && !issue.openFix) {
      score -= 0.6;
      reasons.push({ sign: "-", text: `Pull request #${issue.mentionedBy.number} names this issue without saying it fixes it. Read that one first.`, about: "free" });
    }
    if (issue.askFirst) {
      score -= 1;
      reasons.push({ sign: "-", text: issue.askFirst, about: "free" });
    }
    const many = notOneTask(issue);
    if (many) {
      pickable = false;
      blockers.push({ sign: "-", text: many, about: "free" });
    }
    if (issue.waits) {
      pickable = false;
      blockers.push({ sign: "-", text: issue.waits, about: "free" });
    }
    if (issue.barred) {
      pickable = false;
      blockers.push({ sign: "-", text: issue.barred, about: "free" });
    }
    if (f.kind === "question") {
      pickable = false;
      blockers.push({ sign: "-", text: "It's a question. Answering it in the thread helps; there's no fix to write yet.", about: "free" });
    }
    if (f.blocked) {
      pickable = false;
      blockers.push({ sign: "-", text: `Labelled ${issue.labels.find((l) => BLOCKED_LABEL.test(l))}.`, about: "free" });
    }
    return { issue, features: f, score: Math.round(score * 100) / 100, reasons: [...blockers, ...reasons], pickable };
  });

  return scored.sort((a, b) => Number(b.pickable) - Number(a.pickable) || b.score - a.score || a.issue.number - b.issue.number);
}

// ---------- where to look ----------

export type FileLead = { path: string; why: string; strength: "named" | "trace" | "symbol" | "past" | "lexical" };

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

function moduleFile(path: string, files: string[]): string | null {
  const known = fileSet(files);
  for (const root of ["", "src/", "lib/"]) for (const end of [".py", "/__init__.py"]) if (known.has(root + path + end) && !isTestPath(root + path + end)) return root + path + end;
  return null;
}
/** Boxes an issue form makes everyone tick, "- [x] Read the Contributing Guidelines". The reporter didn't write them, so they name nothing. */
const TICKED = /^\s*[-*]\s+\[[ xX]\]\s.*$/gm;
/** Pages about taking part. Reports link them, and a bug is never in one. */
const HOUSE_RULES = /(^|\/)(?:contributing|code_of_conduct|security|support|governance|licen[cs]e|issue_template|pull_request_template)[^/]*\.(?:mdx?|rst|txt|adoc|ya?ml)$/i;
/** `true` and `string` are in every report, and say nothing about a file that happens to be called true.js. */
const LITERAL = new Set(["true", "false", "null", "none", "undefined", "this", "self", "string", "number", "boolean", "object"]);
/** `index.html` is a file, not something called "html". */
const FILE_NAME = /^\.?[\w-]+\.(?:html?|json|css|scss|less|svg|png|md|ya?ml|toml|lock|txt|vue|svelte|[cm]?[jt]sx?|py|rs|go|rb|java|php)$/i;
const sets = new WeakMap<string[], Set<string>>();
const fileSet = (files: string[]) => { let s = sets.get(files); if (!s) sets.set(files, (s = new Set(files))); return s; };

export function locateFiles(issue: Pick<ScoutIssue, "title" | "body"> & { labels?: string[] }, files: string[], limit = 5, project = ""): FileLead[] {
  const title = plainTitle(issue.title), text = `${title}\n${(issue.body ?? "").replace(TICKED, "")}`;
  const leads = new Map<string, FileLead>(), aboutPages = issueKind({ title: issue.title, labels: issue.labels ?? [] }) === "docs";
  const add = (lead: FileLead) => {
    if (!leads.has(lead.path) && (aboutPages || !HOUSE_RULES.test(lead.path))) leads.set(lead.path, lead);
  };

  for (const re of TRACE_PATH) {
    const frames = [...text.matchAll(re)];
    // Python prints the frame that failed last; JavaScript prints it first.
    if (re === TRACE_PATH[0]) frames.reverse();
    for (const m of frames) {
      const hit = resolveToRepo(m[1]!, files);
      if (hit) add({ path: hit, why: `it's in the stack trace${/(?:line |:)(\d+)/.exec(m[0].slice(m[0].indexOf(m[1]!) + m[1]!.length))?.[1]?.replace(/^/, ", line ") ?? ""}`, strength: "trace" });
    }
  }
  for (const m of text.matchAll(/`([\w@./-]+\.[a-z]{1,5})`|\b((?:[\w-]+\/)+[\w.-]+\.[a-z]{1,5})\b/gi)) {
    const hit = resolveToRepo(m[1] ?? m[2]!, files);
    if (hit) add({ path: hit, why: `the issue names it`, strength: "named" });
  }
  // A bare file name in the prose ("the bug is in fu.py"), when only one file has it.
  for (const m of text.matchAll(/(?<![\w/\\.-])([\w-]+\.(?:py|pyx|[cm]?[jt]sx?|vue|svelte|rb|go|rs|java|kt|php|cs|swift|c|cc|cpp|h))\b(?![\w/(])/g)) {
    const hit = resolveToRepo(m[1]!, files);
    if (hit && !isTestPath(hit)) add({ path: hit, why: `the issue names it (\`${m[1]}\`)`, strength: "named" });
  }
  // Module paths, the way Python reports name code: `django.db.models.query.QuerySet`
  // is django/db/models/query.py. An import line or a package only says how the
  // reporter uses the code, so those wait until everything else has had its say.
  const spoken = new Map<string, string>(), used = new Map<string, string>();
  for (const line of text.split("\n")) for (const m of line.matchAll(/(?<![\w/@.-])([A-Za-z_]\w*(?:\.[A-Za-z_]\w*){1,7})(?![\w/-])/g)) {
    const parts = m[1]!.split(".");
    for (let take = parts.length; take >= 2; take -= 1) {
      const hit = moduleFile(parts.slice(0, take).join("/"), files);
      if (!hit) continue;
      const into = /^\W*(?:from|import)\s/.test(line) || hit.endsWith("__init__.py") ? used : spoken;
      if (!into.has(hit)) into.set(hit, m[1]!);
      break;
    }
  }
  const byModule = (from: Map<string, string>) => { for (const [path, name] of [...from].slice(0, 3)) add({ path, why: `the issue names the module \`${name}\``, strength: "named" }); };
  byModule(spoken);
  // Symbols in backticks (`useQuery`, `Client.close`) → files whose basename matches.
  for (const m of text.matchAll(/`([A-Za-z_][\w]*(?:\.[A-Za-z_]\w*)?)\(?\)?`/g)) {
    const sym = m[1]!.split(".").pop()!.toLowerCase();
    if (sym.length < 4 || LITERAL.has(sym) || FILE_NAME.test(m[1]!)) continue;
    const match = files.filter((f) => {
      const base = f.split("/").pop()!.replace(/\.\w+$/, "").toLowerCase().replace(/[-_]/g, "");
      return base === sym.replace(/[-_]/g, "") && !isTestPath(f);
    });
    if (match.length === 1) add({ path: match[0]!, why: `a file is named after \`${m[1]}\`, which the issue mentions`, strength: "symbol" });
  }
  if (leads.size < limit) {
    const index = new BM25Index(
      files.filter((f) => !isTestPath(f) && !f.startsWith(".github/") && !/(^|\/)test[_-][^/]*$/i.test(f) && (isCodePath(f) || /\.(?:mdx?|rst|adoc)$/i.test(f))).map((f) => ({ id: f, text: f.replace(/[/_.-]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2") })),
    );
    // BM25 orders the candidates; a lead needs a title word in the file's own
    // name (not just its directory), because absolute BM25 scores shift with
    // repository size and a fixed cut-off would be arbitrary.
    // A bug is fixed in code, so a page about the feature comes after the file
    // that implements it, however similar the names.
    // The project's own name is in half its titles and paths, so sharing it says nothing.
    const itsName = new Set(contentTokens(project.replace(/[/_.-]+/g, " ")).concat(contentTokens(project)));
    const titleTerms = new Set(contentTokens(title).filter((t) => !itsName.has(t)));
    // The title goes in as written: search() stems it itself, and stemming twice loses words ("settings" → "setting" → "sett").
    const hits = index.search(title, limit * 3);
    const pages = hits.filter((h) => isDocPath(h.id)), code = hits.filter((h) => !isDocPath(h.id));
    for (const hit of aboutPages ? [...pages, ...code] : [...code, ...pages]) {
      const base = hit.id.split("/").pop()!.replace(/\.\w+$/, "");
      const baseTerms = contentTokens(base.replace(/[_.-]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2"));
      const shared = baseTerms.filter((t) => titleTerms.has(t) && t.length >= 4);
      if (!shared.length) continue;
      add({ path: hit.id, why: `its file name shares "${shared[0]}" with the issue title (weak lead: confirm by reading it)`, strength: "lexical" });
      if (leads.size >= limit) break;
    }
  }
  byModule(used);
  return [...leads.values()].slice(0, limit);
}

/** "file", "basename": an ordinary word, so finding it in a traceback says little about where a bug is. */
const isPlainWord = (name: string) => /^[a-z]+$/.test(name);

const WEIGHT: Record<FileLead["strength"], number> = { trace: 3, named: 2.5, symbol: 1.5, past: 1, lexical: 0.8 };
/**
 * The leads again, now that the code has been read: a file that defines a name
 * the report uses moves up, more so for a name in the title and for one few
 * files define. A name defined in many files says nothing.
 */
export function leadsFromCode(issue: Pick<ScoutIssue, "title" | "body">, leads: FileLead[], code: Pick<DefinitionIndex, "definedIn">, limit = 5): FileLead[] {
  const found = new Map(leads.map((lead, i) => [lead.path, { lead, score: WEIGHT[lead.strength] - i * 0.05, defines: [] as string[] }]));
  const report = `${issue.title}\n${issue.body ?? ""}`;
  for (const name of devEntities(report).symbols) {
    const at = code.definedIn(name);
    if (!at.length || at.length > 6 || (isPlainWord(name) && !issue.title.includes(name) && !report.includes(`\`${name}`))) continue;
    for (const path of at) {
      const f = found.get(path) ?? { lead: { path, why: "", strength: "symbol" as const }, score: 0, defines: [] };
      f.score += (issue.title.includes(name) ? 2 : 1) / at.length;
      f.defines.push(name);
      found.set(path, f);
    }
  }
  return [...found.values()].sort((a, b) => b.score - a.score).slice(0, limit).map(({ lead, defines }) => {
    if (!defines.length) return lead;
    const names = defines.slice(0, 3).map((n) => `\`${n}\``).join(", ");
    const says = `it defines ${names}, which the issue mentions`;
    return lead.strength === "lexical" || !lead.why ? { ...lead, strength: "symbol", why: says } : { ...lead, why: `${lead.why}; ${says}` };
  });
}

/** Files a fix is written in. Layouts, icons, fixtures and lock files share words with a title but are never where the bug is. */
export function isCodePath(path: string): boolean {
  return /\.(?:py|pyx|pxd|pxi|pyi|[cm]?[jt]sx?|vue|svelte|astro|rb|go|rs|java|kt|kts|scala|cs|fs|php|swift|m|mm|c|cc|cpp|cxx|h|hh|hpp|ex|exs|erl|clj|dart|lua|r|jl|sh|sql|css|scss|less|kv|html|jinja2?)$/i.test(path) && !/(^|\/)(?:examples?|samples?|demos?|playgrounds?|fixtures?|vendor|third_party|dist|build)\//i.test(path) && !/\.min\.|(?:^|\/)(?:jquery|bootstrap)[\w.-]*\.(?:js|css)$|\/(?:test|main)\/resources\/(?!.*\.(?:java|kt|sql|html)$)/i.test(path);
}

export function isDocPath(path: string): boolean {
  return /\.(md|mdx|rst|txt|adoc)$/i.test(path) || /^(docs?|changelog)\//i.test(path);
}

export function isTestPath(path: string): boolean {
  return /(^|\/)(tests?|__tests__|spec|testing)(\/|$)|[._-](test|spec)\.\w+$|(^|\/)test_[^/]+\.py$|_test\.(go|py|rs)$/i.test(path);
}

/** Shared set-up and sample data live among the tests, and nobody adds a test case there, unless the file is named as a test. */
const NAMED_TEST = /(?:^|\/)(?:test[_-][^/]*|[^/]*(?:[._-](?:test|spec)|Tests?))\.\w+$/;
const TEST_HELPER = /(?:^|\/)(?:common|helpers?|utils?|support|fixtures?|testdata|test_?data|snapshots?|__snapshots__|golden|mocks?|__mocks__)\/|(?:^|\/)(?:conftest\.py|__init__\.py|mod\.rs)$/i;
/** Names every folder has. The folder says what the code is about. */
const NAMELESS = /^(?:mod|index|main|lib|__init__|init)$/;

/** The existing test file a reproduction test most naturally goes in. */
export function suggestTestFile(source: string, files: string[]): string | null {
  const parts = source.split("/"), own = parts.pop()!.replace(/\.\w+$/, "").toLowerCase();
  const tests = files.filter((f) => isTestPath(f) && (NAMED_TEST.test(f) || !TEST_HELPER.test(f)));
  const folder = parts.pop()?.toLowerCase() ?? "";
  // "src/index.ts" has no folder to go by either, so only a test with that very name will do.
  if (NAMELESS.test(own) && /^(?:src|source|app|lib|)$/.test(folder)) return tests.find((t) => t.split("/").pop()!.toLowerCase().replace(/\.\w+$/, "").replace(/^test[_-]|[._-](?:test|spec)$/g, "") === own) ?? null;
  const base = NAMELESS.test(own) ? folder : own;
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

/** "https://github.com/someone/vite-bug" and nothing else: they made a project that shows it, the easiest kind to start from. */
function inTheirWords(told: string): string {
  const link = /https?:\/\/[^\s)\]>"]+/.exec(told)?.[0], rest = told.replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/https?:\/\/\S+/g, "").trim();
  const quote = rest.length > 500 ? `${rest.slice(0, 499).trimEnd()}…` : rest;
  if (!link) return `The reporter says how in their own words: “${quote}”`;
  return `The reporter made an example that shows it: ${link}\nOpen it and look for what the issue describes.${quote.length >= 20 ? ` They add: “${quote}”` : ""}`;
}

/** The start of a snippet, cut between lines and never inside one. */
function wholeLines(code: string, max: number): string {
  if (code.length <= max) return code;
  const cut = code.slice(0, max), at = cut.lastIndexOf("\n");
  return `${at > 0 ? cut.slice(0, at) : cut}\n…the rest is in the issue`;
}

export type GuideStep = { title: string; detail: string; evidence: "issue" | "repo" | "missing" };

/** A plain-language, ordered plan. Steps backed by nothing say so. */
export function buildGuide(scored: ScoredIssue, leads: FileLead[], files: string[], testCommand: string | null): GuideStep[] {
  const { issue, features } = scored;
  const r = features.repro;
  const steps: GuideStep[] = [];
  const primary = leads[0];
  const testFile = primary ? suggestTestFile(primary.path, files) : null;

  if (issue.askFirst) steps.push({ title: "Ask for it first", detail: `${issue.askFirst} Comment with what's wrong, the change you'd make and the test you'd add, ask to be assigned, and wait for a yes.`, evidence: "repo" });

  if (features.kind === "try") return [
    ...steps,
    { title: "Check you have what it needs", detail: `The title says it: “${issue.title.replace(SCOPE, "")}”. If you don't have that, pick another one.`, evidence: "issue" },
    { title: "Follow its steps exactly", detail: r.steps.length ? r.steps.map((s, i) => `${i + 1}. ${s}`).join("\n") : "Open the issue and go through it in order. Write down each command and what it printed.", evidence: r.steps.length ? "issue" : "missing" },
    { title: "Report in the thread", detail: "Say your system and versions, what you ran, what you expected and what you saw, also when it all worked. Leave out anything private.", evidence: "missing" },
    { title: "Then ask about a fix", detail: "If something broke, you're the one who can reproduce it. Offer to fix it, and that becomes your pull request.", evidence: "missing" },
  ];

  const look: GuideStep = leads.length
    ? {
        title: "Where to look",
        detail: leads.map((l) => `\`${l.path}\`: ${l.why}`).join("\n"),
        evidence: leads.some((l) => l.strength !== "lexical") ? "issue" : "repo",
      }
    : { title: "Where to look", detail: "Nothing in the issue points at a file. Search the code for the error message or the function named in the title.", evidence: "missing" };
  // There's nothing to reproduce in a request or on a docs page, so those get their own plan.
  if (features.kind === "docs") return [
    ...steps,
    { ...look, title: "Find the page" },
    { title: "Fix only what the issue names", detail: "Keep the page's wording and layout, so a maintainer can check the change in one look.", evidence: "issue" },
    { title: "Read it the way readers will", detail: "Build the docs if the contributing guide says how, or use GitHub's preview, and click every link you touched.", evidence: "missing" },
    { title: "Send it", detail: `Open a PR that says "Fixes #${issue.number}" and shows the page before and after.`, evidence: "issue" },
  ];
  const wanted = issue.labels.find((l) => FRIENDLY_LABEL.test(l));
  if (features.kind === "feature" && !issue.askFirst) steps.push(wanted
    ? { title: "Say how you'd do it", detail: `It's labelled ${wanted}, so help is welcome. Describe your approach in the thread first, in two or three sentences.`, evidence: "issue" }
    : { title: "Ask before you build", detail: "No label says the maintainers want this, so read the thread. If nobody has agreed yet, say in the thread what you'd add and how it would be used, and wait for a yes.", evidence: "missing" });

  steps.push(
    testCommand
      ? { title: "Get the tests running first", detail: `Copy the project to your computer (\`git clone\`) and run \`${testCommand}\` before changing anything. If a test fails now, it isn't because of you.`, evidence: "repo" }
      : { title: "Get the tests running first", detail: "Copy the project to your computer (`git clone`) and find how its tests run (CONTRIBUTING.md, the CI workflow, or package scripts). Nothing in the files fetched says the command.", evidence: "missing" },
  );

  if (features.kind === "feature") {
    steps.push(look, {
      title: "Write a test for the new behaviour",
      detail: `${testFile ? `Add it to \`${testFile}\`` : "Add it next to the tests for the closest existing feature"}. It should fail now, because the feature isn't there, and it settles what you're building.`,
      evidence: testFile ? "repo" : "missing",
    }, {
      title: "Build the smallest version",
      detail: `Do only what was agreed in the thread, run the full suite, and open a PR that says "Closes #${issue.number}" with an example of the feature in use.`,
      evidence: "issue",
    });
    return steps;
  }
  if (r.steps.length || r.told || r.codeBlocks.length) {
    const gone = "\n\nDo it on the newest code, not the last release. If it works there, somebody fixed it without closing this: say so in the thread and pick another.";
    const how = r.steps.length ? r.steps.map((s, i) => `${i + 1}. ${s}`).join("\n")
      : r.told ? inTheirWords(r.told)
      : `Run the snippet from the issue:\n\`\`\`\n${wholeLines(r.codeBlocks[0]!, 900)}\n\`\`\``;
    const see = r.errors.find((e) => !/^Traceback/.test(e)) ?? r.actual ?? r.errors[0];
    steps.push({ title: "Reproduce it by hand", detail: `${how}${see ? `\n\nYou should see: ${see.slice(0, 200)}` : ""}${gone}`, evidence: "issue" });
  } else {
    steps.push({
      title: "Reproduce it by hand",
      detail: `The issue doesn't say how to trigger it. Before writing code, ask the reporter in the thread for ${r.missing.join(", ")}.`,
      evidence: "missing",
    });
  }

  steps.push({
    title: "Turn it into a failing test",
    detail:
      (testFile
        ? `Add a test to \`${testFile}\` that does what the reproduction does`
        : primary && isCodePath(primary.path)
          ? `Add a test next to \`${primary.path}\` (no existing test file matches it by name) that does what the reproduction does`
          : "Add a test that does what the reproduction does") +
      (r.expected ? `, and asserts the expected behaviour: ${r.expected.slice(0, 160).replace(/[.\s]+$/, "")}` : ", and asserts the correct behaviour") +
      ". Run it and watch it fail for the same reason the issue describes. A test that fails for a different reason doesn't count.",
    evidence: testFile || (primary && isCodePath(primary.path)) ? "repo" : "missing",
  });

  steps.push(look);

  steps.push({
    title: "Fix, then prove it",
    detail: `Make the smallest change that turns your test green, run the full suite, and open a PR that says "Fixes #${issue.number}" and shows the test failing before and passing after.`,
    evidence: "issue",
  });
  return steps;
}
