/**
 * What newcomers ask of every repo, and where a README keeps the answer:
 * what is it, how do I install it, how do I use it, is it free, who made it,
 * how do I contribute, which Node does it need. Search does badly on these,
 * because "who made this?" shares no word with "Copyright 2016 Jon". Each one
 * is quoted from its usual place, or refused when that place isn't there.
 */
import { contentTokens } from "./rag/text";

export type Quote = { heading: string | null; text: string };

const INSTALL = /^\s*(?:[$>]\s*)?((?:npm (?:i|install|add)|pnpm (?:add|i|install)|yarn (?:global )?add|bun add|deno add|npx|pip3? install|uv (?:add|pip install)|poetry add|conda install|cargo (?:add|install)|go (?:get|install)|brew install|gem install|composer require|dotnet add|docker (?:pull|run)|apt(?:-get)? install|curl )\s*\S.*)$/;
/** "Install it with Helm" is about Helm. A command for something else doesn't answer it. */
const INSTALLS_WITH = /\b(?:with|using|via|through|from|by)\s+(helm|homebrew|brew|npm|node|yarn|pnpm|bun|deno|pip|pipx|python|uv|poetry|conda|cargo|go|gem|apt|dnf|pacman|choco|scoop|winget|docker|nuget|composer|luarocks)\b/i;
export function installsWith(question: string): { rest: string; runs: (command: string) => boolean } {
  const tool = INSTALLS_WITH.exec(question)?.[1]?.toLowerCase(), called: Record<string, string> = { python: "pip3?|uv", node: "npm|npx|yarn|pnpm", homebrew: "brew", pip: "pip3?", nuget: "nuget|dotnet|Install-Package", apt: "apt(?:-get)?" };
  return { rest: question.replace(INSTALLS_WITH, ""), runs: tool ? (c) => new RegExp(`(?:^|[\\s|&])(?:${called[tool] ?? tool})(?=\\s)`, "i").test(c) : () => true };
}
/** "How do I install it?" is answered by a command, and commands sit in code blocks, which quoting skips. */
function installLine(source: string, question: string): Quote | null {
  if (!/\b(?:install|installed|installing|installation|set ?up)\b/i.test(question) || contentTokens(question).length > 3) return null;
  const { runs } = installsWith(question);
  let heading: string | null = null, first: Quote | null = null, code = false;
  for (const line of source.split("\n")) {
    if (/^\s*(?:```|~~~)/.test(line)) { code = !code; continue; }
    const h = code ? null : /^#{1,6}\s+(.+?)\s*#*$/.exec(line);
    if (h) { heading = h[1]!; continue; }
    const cmd = code || /^(?: {4}|\t|\s*[$>] )/.test(line) ? INSTALL.exec(line) : null;
    if (!cmd || !runs(cmd[1]!)) continue;
    const quote = { heading, text: cmd[1]!.trim() };
    if (/install|get(?:ting)? started|set ?up|usage|quick/i.test(heading ?? "")) return quote;
    first ??= quote;
  }
  return first;
}
const squash = (t: string) => t.toLowerCase().replace(/<[^>]+>|[^a-z0-9]/g, "");
const ABOUT = /^\s*(?:so,? )?(?:what(?:'s|s| is| are)|what (?:does|do|can)|explain|describe|tell me about)\s+(.+?)(?:\s+(?:do|does|about|for|used for|all about))*\s*[?.!]*\s*$/i;
/** Openings that are credits, notices or signposts rather than what the thing is. */
const NOT_ABOUT = /^(?:documentation|english|translations?|sponsor|supported by|docs|by|for (?:full |more |the )?(?:documentation|docs|information|details)|(?:social media |cover )?photo|difference between|this is the (?:active |main |development )|read (?:the|this)|see (?:the|also)|visit|table of contents|thank|special thanks|our sponsors)\b/i;
const ITSELF = /^(?:it|this|that|(?:this|the) (?:repo|repository|project|library|package|tool|app|thing|code|module|framework)|this (?:for|about))$/i;
/** A README says what it is in its first sentence, under a title that search has nothing to match against. */
function introLine(source: string, question: string, name = ""): Quote | null {
  const subject = ABOUT.exec(question.slice(0, 500).replace(/\s+/g, " "))?.[1]?.replace(/^(?:a|an|the)\s+/i, (m) => (ITSELF.test(question) ? m : "")) ?? "";
  if (!subject) return null;
  let title: string | null = null, code = false, skip = false, para: string[] = [];
  const said = (): string | null => {
    const raw = para.join(" ").replace(/<!--.*?-->/g, " ");
    para = [];
    if (/\[!\w+\]/.test(raw)) return null;
    const text = raw.replace(/<(https?:[^>]+)>/g, "$1").replace(/<[^>]+>/g, " ").replace(/!\[[^\]]*\](?:\([^)]*\)|\[[^\]]*\])/g, " ").replace(/\[\s*\](?:\([^)]*\)|\[[^\]]*\])/g, " ").replace(/&\w+;/g, " ").replace(/\s+/g, " ").replace(/<!--.*?-->/g, " ").trim();
    // A row of links or badges is navigation, not a sentence.
    const prose = raw.replace(/<a\b.*?<\/a>/gi, " ").replace(/<[^>]+>/g, " ").replace(/!\[[^\]]*\](?:\([^)]*\)|\[[^\]]*\])/g, " ").replace(/\[[^\]]*\](?:\([^)]*\)|\[[^\]]*\])/g, " ").match(/[a-z]{2,}/gi)?.length ?? 0;
    if (prose < 3 || NOT_ABOUT.test(text.replace(/^\W+/, "")) || /^\W*(?:.{0,20}\b)?(?:sponsors?|supporters?|backers)\b.{0,30}$/i.test(text)) return null;
    // Half a sentence, cut from the middle of a list.
    if (/^[a-z]/.test(text) && !squash(text).startsWith(squash(name.split("/").pop()!)) && !/\b(?:is|are|provides?|lets?|allows?|makes?|helps?|for|to)\b/.test(text.slice(0, 80))) return null;
    const cut = /^.{25,240}?[.!](?=\s|$)/.exec(text)?.[0] ?? text;
    return cut.replace(/\[([^\]]+)\](?:\([^)]*\)|\[[^\]]*\])/g, "$1").replace(/\*\*|__/g, "").trim();
  };
  const about = (intro: string) => {
    const want = squash(subject);
    return ITSELF.test(subject.trim()) || (want.length > 1 && (want === squash(title ?? "") || want === squash(name.split("/").pop()!) || squash(intro).startsWith(want)));
  };
  let seen = 0;
  for (const line of [...source.split("\n"), ""]) {
    if (/^\s*(?:```|~~~)/.test(line)) { code = !code; para = []; continue; }
    if (code) continue;
    const h = /^(#{1,6})\s+(.+?)\s*#*$/.exec(line) ?? (/^\s*<h1\b[^>]*>(.*?)(?:<\/h1>|$)/i.exec(line)?.[1] ? ["", "#", /^\s*<h1\b[^>]*>(.*?)(?:<\/h1>|$)/i.exec(line)![1]!] : null);
    const under = /^\s*(?:=+|-{3,})\s*$/.test(line) && para.length === 1;
    const blank = !line.trim() || /^\s*(?:<br\s*\/?>\s*)+$/i.test(line) || /^\s*(?:[-*_]\s*){3,}$|^\s*\|/.test(line) || /^\s*\[[^\]]+\]:\s*\S/.test(line) || /^\s*(?:@\w+\s|<\/?t[dhr]\b|<\/?t(?:able|head|body)\b)/i.test(line) || /^\s*<\/?(?:p|div|table|h\d|ul|center|picture|details)\b[^>]*>\s*$/i.test(line) || /^\s*(?:[-*+]|\d+\.)\s+\S/.test(line);
    if (h || blank || under) {
      if (under) { title ??= para[0]!; para = []; continue; }
      const text = skip ? (para = [], null) : said();
      if (text) return about(text) ? { heading: null, text } : null;
      if (h) {
        if (/sponsor|thank you|supporters/i.test(h[2]!)) { skip = true; continue; }
        if (!title && h[1]!.length <= 2) title = h[2]!.replace(/!?\[([^\]]*)\](?:\([^)]*\)|\[[^\]]*\])/g, "$1");
        else skip = !(h[2]!.length < 500 && /^\W*\[.*\]\(.*\)\W*$/.test(h[2]!)) && /install|usage|get(?:ting)? started|quick|contents|sponsor|licen[sc]e|example|features|api|note|breaking|upgrad|migrat|require/i.test(h[2]!);
        if (++seen > 4) return null;
      }
      continue;
    }
    para.push(line.replace(/^\s*>\s?/, ""));
  }
  return null;
}

type Line = { text: string; raw: string; heading: string | null; code: boolean; shell: boolean };
let read: { source: string; lines: Line[] } | null = null;
/** The last text's lines are kept: people ask one repo several things. */
const linesOf = (source: string): Line[] => {
  if (read?.source === source) return read.lines;
  const out: Line[] = [];
  let heading: string | null = null, code = false, shell = false;
  const all = source.split("\n");
  for (const [i, raw] of all.entries()) {
    const fence = /^\s*(?:```|~~~)\s*(\w*)/.exec(raw);
    if (fence) { code = !code; shell = code && /^(?:sh|bash|shell|console|zsh|cmd|powershell|text|txt)$/i.test(fence[1]!); continue; }
    const h = code ? null : /^#{1,6}\s*(.+?)\s*#*$/.exec(raw)?.[1] ?? (/^\s*(?:=+|-{3,})\s*$/.test(all[i + 1] ?? "") && raw.trim() ? raw : null);
    if (h) { heading = h.replace(/!?\[([^\]]*)\](?:\([^)]*\)|\[[^\]]*\])/g, "$1").trim(); continue; }
    // Badges and link definitions only name these things; they don't say them.
    if (!code && (/^\s*\[[^\]]+\]:\s*\S/.test(raw) || /^\s*(?:=+|-{3,})\s*$/.test(raw))) continue;
    const text = code ? raw.trim() : raw.replace(/<(https?:[^>]+)>/g, "$1").replace(/<[^>]+>/g, " ").replace(/\[!\[[^\]]*\](?:\([^)]*\)|\[[^\]]*\])\](?:\([^)]*\)|\[[^\]]*\])/g, " ").replace(/!\[[^\]]*\](?:\([^)]*\)|\[[^\]]*\])/g, " ").replace(/\[([^\]]+)\](?:\([^)]*\)|\[[^\]]*\])/g, "$1").replace(/^\s*(?:>|[-*+]\s)\s*/, "").replace(/\*\*|__/g, "").replace(/&copy;/g, "\u00a9").replace(/&\w+;/g, " ").replace(/\s+/g, " ").trim();
    if (text) out.push({ text, raw, heading, code, shell });
  }
  read = { source, lines: out };
  return out;
};
const LICENCE = /\b(?:MIT|ISC|Apache|BSD|[AL]?GPL|MPL|Unlicense|CC0|WTFPL|Blue Oak|public domain)\b/;
const sentence = (t: string, want: RegExp) => t.match(/[^.!?]+(?:[.!?](?!\s|$)[^.!?]*)*[.!?]?/g)?.find((x) => want.test(x))?.trim() ?? t;
const said = (lines: Line[], want: RegExp, not?: RegExp): Quote | null => {
  const l = lines.find((x) => !x.code && want.test(x.text) && !not?.test(x.text));
  return l ? { heading: null, text: sentence(l.text, want) } : null;
};
const under = (lines: Line[], head: RegExp) => lines.filter((l) => !l.code && l.heading !== null && !/^\s*\|/.test(l.raw) && head.test(l.heading) && /[a-z]{3}/i.test(l.text));

/** Said to people who contribute, and no help to one who wants to. */
export const THANKS = /\bthank(?:s|ful|\s+you)\b/i;
const unthanked = (lines: Line[]) => lines.map((l) => (l.code || !THANKS.test(l.text) ? l : { ...l, text: l.text.split(/(?<=[.!?])\s+/).filter((x) => !THANKS.test(x)).join(" ") }));

const one = (q: Quote | null) => (q ? [q] : []);
const IT = "(?:it|this|that|(?:this|the) (?:repo|repository|project|library|package|tool|app|code|module|framework))";
const USUAL: Array<[RegExp, (lines: Line[]) => Quote[]]> = [
  [new RegExp(`^(?:is ${IT} (?:free|open[- ]?source)(?: to use)?|(?:what|which)(?:'s| is)? (?:the |its )?licen[sc]e(?: is it)?(?: under)?|(?:what|which) licen[sc]e (?:is|does) .+|can i use ${IT} (?:commercially|for free|at work|in a commercial \\w+))$`, "i"), (lines) => {
    const low = under(lines, /licen[sc]e|copyright|legal/i);
    const l = low.find((x) => LICENCE.test(x.text)) ?? lines.find((x) => !x.code && LICENCE.test(x.text) && /licen[sc]e/i.test(x.text)) ?? low[0];
    // "## License (MIT)" says it in the heading.
    const h = !l || !LICENCE.test(l.text) ? lines.find((x) => x.heading && LICENCE.test(x.heading) && /licen[sc]e/i.test(x.heading))?.heading : null;
    return h ? [{ heading: null, text: h }] : l ? [{ heading: null, text: sentence(l.text, LICENCE) }] : [];
  }],
  [new RegExp(`^who(?:'s| is| are)? (?:made|wrote|created|built|maintains?|develops?|owns|(?:the )?(?:authors?|maintainers?|creators?|owners?)(?: of)?)(?: ${IT})?$|^who(?:'s| is) behind ${IT}$`, "i"), (lines) => {
    const by = under(lines, /^\W*(?:authors?|maintainers?|created by|credits?)\W*$/i)[0];
    return one(by ? { heading: by.heading, text: by.text } : said(lines, /\b(?:created|made|written|developed|maintained|authored|built)(?: with \S+)?(?: and \w+)* by\s+["'*_[(@]?[A-Z@]|^\W*authors?\s*:/, /automatically|generated/i) ?? said(lines, /(?:copyright|\u00a9)\s.*\b[A-Z][a-z]+/i, /notice|holder|permission|above/i));
  }],
  [/^(?:how (?:do|can) (?:i|we|you) contribute(?: to .+)?|can i contribute(?: to .+)?|how to contribute(?: to .+)?|contributing)$/i, (lines) =>
    one(said(unthanked(under(lines, /^\W*(?:how to |want to )?contribut\w*(?: (?:to|guide|code).*)?\W*$/i)), /contribut|pull request|\bPRs?\b|issue|clone|fork|guide/i) ?? said(unthanked(lines), /contributing guide|CONTRIBUTING|contributions? (?:are|is) (?:always )?welcome|(?:pull requests|PRs) (?:are )?welcome|to contribute/i))],
  [/^(?:(?:what|which) (?:version of )?node(?:\.?js)?(?: versions?)?(?: do i need| is (?:required|needed|supported)| does .+)?|(?:what|which) node(?:\.?js)? versions? .*)$/i, (lines) =>
    one(said(lines, /\bnode(?:\.?js)?\b(?:\s+(?:version|versions|engine))?\s*(?:is\s+)?(?:>=?|\u2265|\^|~|v)?\s*\(?\^?v?\d+/i, /benchmark|\.env\b|ops\/sec|using node|node:\w/i) ?? said(lines, /(?:requires?|supports?|needs?|minimum|works (?:on|in|with)|tested (?:on|with|in)).{0,40}\bnode(?:\.?js)?\b.{0,20}\d/i))],
  [new RegExp(`^(?:how (?:do|can|should) (?:i|we|you) (?:use ${IT}|get started(?: with ${IT})?|start(?: using ${IT})?)|how to (?:use ${IT}|get started|start)|(?:show me |give me |is there |do you have |any )?(?:an? )?(?:code |usage |quick |basic |simple )*examples?(?: please)?|getting started|usage)$`, "i"), (lines) => {
    const code = lines.filter((l) => l.code && !l.shell && !INSTALL.test(l.raw) && /[a-z]/i.test(l.text) && !/^(?:\/\/|\/?\*|#|<!--)/.test(l.text));
    const at = code.find((l) => /usage|example|quick|start|basic|how to|synopsis|guide|tutorial/i.test(l.heading ?? "")) ?? code[0];
    if (!at) return [];
    const block = code.slice(code.indexOf(at), code.indexOf(at) + 12).filter((l) => l.heading === at.heading);
    const load = block.find((l) => /^(?:import\b|(?:const|var|let)\b.*\brequire\()/.test(l.text)), from = load ? block.findIndex((l, i) => i >= block.indexOf(load) && /["']/.test(l.text)) : -1, call = block.find((l, i) => i > from && l !== load && !/^(?:import\b|(?:const|var|let)\b.*\brequire\(|["']use|export\b|\}|\{$)/.test(l.text) && /[(=:<]/.test(l.text));
    return [call, load].filter((l) => l !== undefined).map((l) => {
      // "import {" goes on until its "from".
      if (!/^import\s*\{?[^"']*$/.test(l.text)) return { heading: null, text: l.text };
      const rest = block.slice(block.indexOf(l)), end = rest.findIndex((x) => /["']/.test(x.text));
      return { heading: null, text: end < 0 ? l.text : rest.slice(0, end + 1).map((x) => x.text).join(" ") };
    });
  }],
];

/**
 * The answer to a usual question, word for word. An empty list means it was
 * one, and the README doesn't say. Null means it wasn't, so search for it; a
 * visitor's own file has no usual places, so there a miss is searched for too.
 */
export function usualAsk(source: string, question: string, name?: string): Quote[] | null {
  const direct = installLine(source, question) ?? introLine(source, question, name);
  if (direct) return [direct];
  const q = question.trim().replace(/[\s?.!]+$/, "").replace(/\s+/g, " ");
  const find = USUAL.find(([asks]) => asks.test(q))?.[1];
  if (!find) return null;
  const quotes = find(linesOf(source));
  return quotes.length || name ? quotes : null;
}
