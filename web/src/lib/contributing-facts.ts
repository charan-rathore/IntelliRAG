/**
 * What someone needs to know before a first pull request: which branch, whether
 * there's an agreement to sign, whether AI help is allowed, how to run the
 * linter or one test, whether to ask first, and where to get help. Word search
 * answers these with any page that says "pull request", so they are read from
 * the contribution guide and the pull request template. When neither says, the
 * answer is no, with what to do instead.
 */
import { languages, testCommand, type Fact, type File, type Project } from "./project-facts";

export type Rule = "branch" | "agreement" | "ai" | "lint" | "oneTest" | "permission" | "changelog" | "help";

const OURS = String.raw`(?:pull[- ]?requests?|prs?|merge requests?|contribut\w*|patch(?:es)?|submit\w*|open source policy)`;
const ASKS: Array<[Rule, RegExp]> = [
  ["agreement", /\b(?:cla|dco|contributor licen[sc]e agreement|developer certificate of origin|sign(?:ed)?[- ]?off)\b/i],
  ["ai", new RegExp(String.raw`^(?=.*\b(?:ai|llms?|chatgpt|copilot|claude|cursor|codex|gemini|ai[- ]generated|vibe[- ]?cod\w+)\b)(?=.*\b(?:${OURS}|ai policy|policy on ai)\b)(?=(?:can|may|am|is|are|do|does|should|what|will|could)\b)`, "i")],
  ["changelog", /\b(?:need|have|should|must|do i|do we|add|write|update|where)\b.*\b(?:change ?log|news ?fragment|news (?:entry|file)|release notes?)\b(?!.*\b(?:latest|last|version)\b)/i],
  ["branch", new RegExp(String.raw`^(?:which|what|from which|against which|to which|on which)\b.*\bbranch\b.*(?:${OURS}|\b(?:target|against|base|start|fork|work|use|branch (?:from|off))\b)|^(?:which|what) (?:is the )?(?:base|target|default|right) branch\b|^(?:where|against what) (?:do|should) (?:i|we) (?:send|open|target|submit) (?:my |a |the )?${OURS}$`, "i")],
  ["oneTest", /\brun\b.*\b(?:single|one|individual|specific|particular|only one|just one)\b.*\btests?\b|\brun\b.*\btests?\b.*\b(?:only|individually|by name|one file|single file)\b/i],
  ["lint", /^(?:how (?:do|can|should) (?:i|we)|how to|what(?:'s| is) the command to) (?:run|use|start|format|lint|check)\b.{0,20}\b(?:lint(?:er|ers|ing)?|formatter|code style|style checks?|pre-?commit|(?:the|my) code)$|^(?:which|what) (?:linter|formatter|code style)\b/i],
  ["permission", /^(?:do|does|will|are|is) (?:they|it|the project|this project|this repo|maintainers|you guys|this) (?:accept\w*|tak(?:e|ing)|want|open to|allow\w*) (?:any |new |outside |external |community )*(?:contribut\w*|pull requests?|prs?)\b|\b(?:why|will|would|what gets|what makes|can) (?:was |did |is )?(?:my |a |the )?(?:pull requests?|prs?)\b.*\bclosed?\b|\b(?:ask|permission|assigned|assign|claim|tell (?:someone|anyone))\b.*\b(?:before|issue|start|work\w*|first)\b|\bjust (?:start|open)\b.*\b(?:issue|pull request|pr)\b/i],
  ["help", /^where (?:can|do|should|could) (?:i|we) (?:ask|get help|get support|go for help|talk|chat|post)\b(?!.*\b(?:config|setting|option|file|key|token)\b)|^(?:how|where) (?:do|can) (?:i|we) (?:get help|contact|reach)\b|^is there (?:a|an) (?:discord|slack|forum|chat|community|mailing list|matrix|gitter|irc)\b/i],
];
/** Which of these a question is. About the project's own rules, so "ask" and "branch" alone aren't enough. */
export function ruleAsked(question: string): Rule | null {
  const q = question.replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, " ").trim().replace(/[\s?.!\uff1f]+$/, "");
  return ASKS.find(([, is]) => is.test(q))?.[0] ?? null;
}

export const PR_TEMPLATE = /(?:^|\/)pull_request_template(?:\.(?:md|txt))?$|(?:^|\/)pull_request_template\/[^/]+\.md$/i;
const GUIDE = /(?:^|\/)(?:contributing(?:[_-]guid(?:e|elines))?|contribute|contributor[\w-]*|hacking)(?:\.(?:md|rst|txt|adoc))?$|(?:^|\/)(?:contributing|contributors?)\/[^/]+\.(?:md|rst|txt|adoc)$/i, DEV = /(?:^|\/)(?:develop(?:ment|ing|er)?|dev(?:-guide)?|building|testing)\.(?:md|rst|txt|adoc)$/i;
/** A page of its own for the AI rules, and the rules a project gives to coding agents. */
const AI_PAGE = /(?:^|\/)(?:ai|llm|genai)[_-]?(?:usage|use|tool|contribution)?s?[_-]?(?:policy|guidelines|rules)\.(?:md|rst|txt)$/i, AGENTS = /^(?:\.github\/)?AGENTS\.md$/i;
/** AGENTS.md is written to a machine. This is the part of it a person has to know. */
const FOR_PEOPLE = /\b(?:first[- ]time|new) contributors?\b|\b(?:not|never|only) (?:be )?(?:accept\w*|allow\w*|permit\w*)\b|\bwill be (?:closed|blocked|banned|rejected)\b/i;
const ABOUT_US = /\b(?:contribut\w*|develop(?:ment|ing)|hacking|pull requests?|support|help|community|questions?|contact|chat|getting in touch|feedback|discuss\w*)\b/i;
/** A section for the people who cut releases, not for a newcomer. */
const THEIRS = /\b(?:releas(?:e|es|ing)|publish\w*|maintainers?|backport\w*|cherry|triag\w*|governance|for reviewers|merging|committers?)\b/i;

type Said = { text: string; line: number; path: string; heading: string; rank: number; code: boolean; lead?: string };
const NOT = /\b(?:do not|don't|never|must not|should not|shouldn't|no|not allowed|not accept(?:ed|ing)?)\b/i;
/** The guide as sentences, each with the line it starts on. Paragraphs are wrapped by hand in most of them. */
function sentences(f: File, rank: number, onlyAbout: boolean): Said[] {
  const out: Said[] = [], rows = f.text.split("\n"); let heading = "", lead = "", code = false, held: Array<{ t: string; n: number; item?: boolean }> = [];
  const flush = () => {
    if (!held.length) return;
    let all = ""; const at: number[] = [];
    for (const h of held) { const t = (all ? " " : "") + h.t; for (let i = 0; i < t.length; i++) at.push(h.n); all += t; }
    let from = 0; const item = held[0]!.item;
    // "Please DO NOT:" and then a list. An item quoted without it says the opposite.
    if (!item) lead = /:[*_\s]*$/.test(all) && NOT.test(all) ? all : "";
    for (const m of [...all.matchAll(/(?<!\b(?:e\.g|i\.e|etc|vs|no|St|Dr))[.!?:](?:["'`*)\]]{0,3})(?=\s+(?:["'`*([_]{0,3}[A-Z0-9]))/g)].map((x) => x.index + x[0].length).concat(all.length)) {
      const t = all.slice(from, m).trim(); if (/\w{2}/.test(t)) out.push({ text: t, line: at[from + (all.slice(from, m).length - all.slice(from, m).trimStart().length)] ?? held[0]!.n, path: f.path, heading, rank, code: false, ...(item && lead ? { lead } : {}) }); from = m;
    }
    held = [];
  };
  const about = () => !onlyAbout || ABOUT_US.test(heading);
  rows.forEach((raw, i) => {
    if (/^\s*(?:```|~~~)/.test(raw)) { flush(); code = !code; return; }
    const l = raw.replace(/<!--|-->/g, " ");
    if (code) { if (l.trim() && about()) out.push({ text: l.trim(), line: i + 1, path: f.path, heading, rank, code: true }); return; }
    const under = /^([=\-~^"'*+#])\1{3,}\s*$/.test(rows[i + 1] ?? "") && /^\S.{1,90}$/.test(l);
    const h = /^\s{0,3}#{1,6}\s+(.+?)\s*#*$/.exec(l)?.[1] ?? /^={1,5} (.+)$/.exec(l)?.[1] ?? (under ? l.trim() : undefined);
    if (h) {
      flush(); heading = h; lead = "";
      // "# do not use AI when writing code": the title is the rule.
      if (NOT.test(h) && /\b(?:AI|LLMs?)\b/.test(h)) out.push({ text: h, line: i + 1, path: f.path, heading, rank, code: false });
      return;
    }
    if (!l.trim() || /^([=\-~^"'*+#])\1{3,}\s*$/.test(l.trim()) || /^\s*(?:\.\. |:\w+: |\[[^\]]+\]:\s|\|\s*$)/.test(l)) { flush(); return; }
    if (!about()) return;
    const item = /^\s*(?:[-*+]|\d+[.)]|#\.)\s+(?:\[[ xX]\]\s*)?(.*)$/.exec(l) ?? /^\s*>\s?(?:\[!\w+\]\s*)?(.*)$/.exec(l);
    if (/^\s*(?:[-*+]|\d+[.)]|#\.)\s+/.test(l)) flush();
    held.push({ t: (item?.[1] ?? l).trim(), n: i + 1, item: held.length ? held[0]!.item : /^\s*(?:[-*+]|\d+[.)]|#\.)\s+/.test(l) });
  });
  flush();
  return out;
}

const tidy = (t: string) => t.replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\[([^\]]+)\](?:\([^)]*\)|\[[^\]]*\])/g, "$1").replace(/:(?:[a-z]+:)?[a-z]+:`~?([^`<]+?)(?:\s*<[^>]*>)?`/g, "$1").replace(/`([^`<]+?)\s*<https?:[^>]*>`__?/g, "$1").replace(/``/g, "`").replace(/<(https?:[^>]+)>/g, "$1").replace(/<\/?[a-z][a-z0-9]*(?:\s[^>]*)?\/?>/gi, "").replace(/\s+/g, " ").trim();

const NAMED = String.raw`(?:the |our |its )?(?:latest |current |default |upstream |project's |repository's )*[\`'"*]{0,3}(?:upstream\/|origin\/)?(main|master|dev|develop|development|next|staging|trunk|unstable|canary|edge|nightly|devel|v?\d+(?:\.\d+)?\.x)(?![\w/-])[\`'"*]{0,3}`;
const AIMED = new RegExp(String.raw`\b(?:against|target(?:s|ing|ed)?|pull requests? (?:to|on|into)|prs? (?:to|on|into)|merge[ds]? (?:in)?to|submitted to|based (?:on|off(?: of)?))\s+${NAMED}`, "i"), CUT = new RegExp(String.raw`\b(?:branch\w*|fork\w*|checkout|start\w*)\b.{0,60}?\b(?:from|off(?: of)?|on(?:to)?)\s+${NAMED}`, "i");
/** How well a sentence answers, 0 when it doesn't. */
const FITS: Record<Exclude<Rule, "lint" | "oneTest">, (t: string, s: Said) => number> = {
  branch: (t) => (AIMED.test(t) ? (/\b(?:pull requests?|prs?|changes|contributions?|submit\w*|patch\w*|features?|fix\w*)\b/i.test(t) ? 5 : 3) : CUT.test(t) ? 3 : 0),
  agreement: (t, s) => (/contributor licen[sc]e agreement|\bI?CLA\b|sign(?:ed)?-off|\bsign off (?:your|all|each|every|commits)\b|\bDCO\b|developer certificate/i.test(t) ? 1 + (/\b(?:must|need|required?|sign|complete|submit|accompanied|agree|accept|please|before|ask(?:ed)?|we use|made under|signed off with|check fails|git commit -s)\b/i.test(t) ? 3 : 0) + (/\b(?:before|must|need|accompanied|required)\b/i.test(t) ? 1 : 0) - (/\b(?:corporate|employer|company|grants?|ensures?)\b/i.test(t) ? 1 : 0) - (/^signed-off-by:/i.test(t) || s.code ? 2 : 0) : 0),
  ai: (t, s) => (/\b(?:AI|A\.I\.|LLMs?|ChatGPT|Copilot|agentic|generative|(?:code|coding) agents?)\b/.test(t) && !/\b(?:api key|model|provider|sdk|prompt|server)\b/i.test(t) ? 1 + (/\b(?:welcome|disclos\w*|not accept\w*|must|allow\w*|prohibit\w*|responsib\w*|ban\w*|do not|don't|never|reject\w*|close[ds]?|used|using|own|understand|not permitted|policy)\b/i.test(t) ? 3 : 0) + (/\b(?:AI|LLM)\b/.test(s.heading) ? 1 : 0) + (/\b(?:welcome|disclosed?|not accept(?:ed)?|prohibit(?:ed)?|bann?(?:ed)?|not allow(?:ed)?|allowed|do not submit)\b/i.test(t) ? 2 : 0) + (/\b(?:do not|don't|never) use (?:any )?(?:AI|LLM)/i.test(t) && !/\bif\b/i.test(t) ? 3 : 0) + (AI_PAGE.test(s.path) ? 2 : 0) + (/\b(?:pull requests?|PRs?|issues?)\b.{0,90}\bonly\b.{0,40}\b(?:accepted|approved|assigned|triaged)\b|\bonly\b.{0,40}\b(?:accepted|approved|assigned) issues?\b/i.test(t) ? 7 : 0) - (/^\W*no AI\b/i.test(t) ? 4 : 0) - (/^\W*(?:please )?(?:see|read|refer to|check)\b.{0,60}\b(?:policy|guidelines)\b/i.test(t) ? 4 : 0) : 0),
  permission: (t) => {
    const work = /\b(?:issues?|work\w*|cod(?:e|ing)|start\w*|pull requests?|prs?|chang\w*|features?|implement\w*|fix\w*)\b/i.test(t); if (!work) return 0;
    if (/\b(?:do(?:n't| not) need|no need|not necessary|needn't|not required|without)\b.{0,40}\b(?:ask\w*|permission|assign\w*|claim\w*|wait\w*)\b/i.test(t)) return 7;
    if (/\bI(?:'m| am| was| have been) assigned to\b.{0,20}\bissue\b/i.test(t)) return 6;
    if (/\b(?:claim|assign(?:ed)?|comment on)\b.{0,50}\b(?:issue|it|yourself|you|before)\b/i.test(t) && /\b(?:before|please|should|must|only|need)\b/i.test(t)) return 5;
    if (/\b(?:before|first|prior to)\b/i.test(t) && /\b(?:open(?:ing)?|creat(?:e|ing)|fil(?:e|ing)|rais(?:e|ing)|start(?:ing)?)\s+(?:(?:an?|the|new|github)\s+)*(?:issue|discussion|ticket)\b|\bdiscuss(?:ed)?\b(?! board)|\bask\b(?! you)/i.test(t) && !/\bquestion\b|\bautomatically\b|\bbefore (?:you )?(?:creat|open|submit|fil)\w* (?:an? |the )?(?:new )?issue\b/i.test(t)) return 4;
    return 0;
  },
  changelog: (t) => (/\b(?:change ?logs?|changes\.(?:md|rst|txt)|news ?fragments?|towncrier|changesets?|news (?:entry|file)|news\.(?:rst|md))\b/i.test(t) && /\b(?:add|write|creat\w*|updat\w*|includ\w*|entry|run|new|note)\b/i.test(t) && !/\b(?:release|generates?|generated|automatic\w*|tag)\b/i.test(t) ? 3 + (/\b(?:must|should|please|need|required|for (?:every|any|each)|don't|do not)\b/i.test(t) ? 1 : 0) + (/\bentry|fragment|changeset\b/i.test(t) ? 1 : 0) : 0),
  help: (t) => (/\b(?:discord|slack|github discussions|discussions? (?:page|board|tab|forum)|discussions(?= (?:for|to)\b)|mailing list|forums?|(?<!\b(?:support|compatibility|version|test|build|ci|feature) )matrix(?!\s+(?:of|build|strategy|job))|zulip ?chat|gitter|keybase|irc|telegram|google groups?|subreddit|chat room|office hours)\b|\bStack ?Overflow\b|\bstackoverflow\.com|\/discussions\b/i.test(t.replace(/\bstack overflow\b/g, "")) && /\b(?:questions?|help|ask|support|join|chat|talk|discuss|community|reach|contact|stuck|hang out|find us)\b/i.test(t) ? 3 + (/\b(?:questions?|help|ask|stuck|support)\b/i.test(t) ? 2 : 0) - (t.length > 260 ? 1 : 0) : 0),
};
const SILENT: Record<Rule, string> = {
  branch: "names one. GitHub points a pull request at the project's default branch by itself, which is right unless a maintainer says otherwise.",
  agreement: "asks for one. Where a project needs it, a bot usually comments on your first pull request with the link.",
  ai: "mentions it. Ask in the issue before you open the pull request, and say what you used.",
  permission: "says. One short comment on the issue, with what you plan to do, is enough.",
  changelog: "asks for one. Look at a recently merged pull request to see whether it added a line.",
  help: "gives a place to ask. Open an issue and say it's a question.",
  lint: "gives a command. Look at what runs in the project's checks on a recent pull request.",
  oneTest: "shows it, and we couldn't tell which test tool it uses.",
};

const LINTS = /(?:^|[\s;&|(])((?:(?:uv run|poetry run|pipenv run|hatch run|bundle exec|python3? -m|npx|just|make|\.\/)\s*)?(?:(?:npm|pnpm|yarn|bun) (?:run )?(?:lint|format|fmt|check:?\w*)[\w:-]*|(?<=(?:make|just) )(?:lint|format|fmt|style|check-style)[\w-]*|(?:\.\/)?(?:tools|scripts|bin|script)\/lint[\w.-]*|ruff (?:check|format)|flake8|black |eslint|prettier|biome|pre-commit run|lefthook run|tox -e (?:lint|pre-commit|style|flake8)\w*|nox -s lint\w*|cargo (?:fmt|clippy)|golangci-lint run|gofmt|go vet|(?:rake )?rubocop|gradlew? (?:spotless\w*|ktlint\w*|detekt|checkstyle\w*)|mvnw? \w*spotless[\w:]*|clang-format|dotnet format|mix format|swiftlint|phpcs|composer (?:run )?(?:lint|cs)[\w:-]*)[^`\n]*)/;
const ONE = /(?:::\w|(?:^|\s)-k\s|\s-run[= ]\S|\s--?t(?:ests?|estNamePattern)?[= ]\S|--filter|-E ['"]|\btest\s+[\w/.-]+[/.]\w|pytest\s+\S*\.\w|go test \.?\/?\w+\/|cargo test (?!-)\w|<\S*(?:test|file|name|path)\S*>|\/<\w+>\/|\/\.\.\.(?:\s|$)|TEST=|test[_-]?(?:name|file)\b|\w+_test\.\w+|\.test\.\w+|\.spec\.\w+|\[\w+\])/i;
export const RUNS = /^(?:[A-Z_]+=(?:"[^"]*"|(?!")\S+)\s+)*(?:cd \S+ && )?(?:(?:uv run|poetry run|pipenv run|hatch run|bundle exec|python3? -m|npx|sudo|\.\/(?:\w+\/)*|tools\/|vendor\/bin\/)\s*)?(?:pytest|tox|nox|unittest|jest|vitest|mocha|(?:npm|pnpm|yarn|bun) (?:run )?test\w*|go test|cargo (?:nextest run|test)|gradlew? \S*test|mvnw? \S*test|dotnet test|rspec|rake (?:test|spec)|ctest|phpunit|mix test|swift test|make \S*test(?:[-_](?:units?|all|python|py)[\w-]*)?|runtests|test-(?:backend|js))(?![-:]|\w*\.dev)(?=[\s\w]|$)/i;
/** One test, the way each tool does it. */
const ONE_BY_TOOL: Array<[RegExp, string, string]> = [
  [/\bpytest\b/, "pytest path/to/test_file.py::test_name", "pytest"], [/\bcargo\b/, "cargo test part_of_the_test_name", "Cargo"], [/\bgo test\b/, "go test ./path/to/package -run TestName", "Go"], [/\bdotnet test\b/, "dotnet test --filter TestName", "dotnet"],
  [/\bgradlew?\b/, "./gradlew test --tests \"ClassName.testName\"", "Gradle"], [/\bmvnw?\b/, "mvn test -Dtest=ClassName#testName", "Maven"], [/\brspec\b/, "bundle exec rspec spec/path_spec.rb:42", "RSpec"], [/\bctest\b/, "ctest -R part_of_the_test_name", "CTest"], [/\bphpunit\b/, "vendor/bin/phpunit --filter testName", "PHPUnit"], [/\bmix test\b/, "mix test test/path_test.exs:42", "Mix"], [/\bswift test\b/, "swift test --filter TestName", "Swift"],
];

/**
 * The rule that decides whether a stranger's pull request is read at all: the project takes none, or it closes
 * the ones that skipped a step (an issue with the right label, being assigned, being vouched for).
 * More and more projects have one, and the friendly advice ("comment and start") is wrong there.
 */
export type Gate = { kind: "shut" | "step"; text: string; path: string; lines: number[] };
const SHUT = /\b(?:not|no longer|don't|do not|aren't|isn't|cannot|can't)\b[^.;]{0,30}\b(?:accept\w*|tak(?:e|ing)|open to|merg(?:e|ing))\b[^.;]{0,24}\b(?:contributions|pull requests|prs)\b(?!\s*(?:for|that|which|without|to|if|unless|with|from|containing|until|adding|on|in|of|or|related|against|based|generated|made|written)\b)|\bpull requests (?:are|is) (?:temporarily |currently )?(?:turned off|disabled|closed to)\b/i;
const CLOSES = /\b(?:(?:will|may|are|is|be|get|gets) (?:be )?(?:automatically |immediately )?(?:closed|rejected)\b|automatically closed|closed (?:automatically|without review|immediately))/i;
const STEP = /\b(?:link\w*|reference\w*|associated)\b[^.]{0,60}\bissues?\b|\b(?:assigned|vouch\w*|approved issue|accepted issue|triaged|label(?:l?ed)?)\b|\bwithout (?:an? |prior |any )?(?:\w+ )?(?:issue|approval|discussion)\b|\bno (?:previous|prior) discussion\b|\bissue you can't work on\b|\bfrom (?:anyone|anybody|everyone|everybody) else\b/i;
/** Jaeger: "The linked issue must be open and carry the `help wanted` label." Nothing is closed on the spot, it's flagged and runs out of time, so the closing isn't in the sentence. */
const CARRIES = /\bissues? (?:must|needs? to|has to|have to) (?:already )?(?:be open and )?(?:carry|have|bear) (?:an? |the )?[`"“]([^`"”]{2,40})[`"”] label\b/i;
export function gateOf(docs: File[]): Gate | null {
  const files = docs.filter((f) => GUIDE.test(f.path) || PR_TEMPLATE.test(f.path) || /^readme/i.test(f.path) || AGENTS.test(f.path));
  const says = files.flatMap((f) => sentences(f, GUIDE.test(f.path) ? f.path.split("/").length : 9, /^readme/i.test(f.path))).filter((s) => !s.code && s.text.length < 420 && !THEIRS.test(s.heading));
  const pick = (kind: Gate["kind"], hits: Said[]): Gate | null => { const s = [...hits].sort((a, b) => a.rank - b.rank || a.line - b.line)[0]; if (!s) return null;
    // "Your pull request will be closed" helps nobody without the sentence before it, which says what was missing.
    const at = says.indexOf(s), why = kind === "step" && !CARRIES.test(tidy(s.text)) ? says.slice(Math.max(0, at - 3), at).filter((b) => b.path === s.path && s.line - b.line < 7 && /\b(?:must|unless|only)\b/i.test(b.text) && /\bissues?\b|\bpull requests?\b|\bPRs?\b/i.test(b.text)).at(-1) : undefined;
    return { kind, text: tidy(why ? `${why.text} ${s.text}` : s.text), path: s.path, lines: why && why.line !== s.line ? [why.line, s.line] : [s.line] }; };
  return pick("shut", says.filter((s) => !s.lead && SHUT.test(tidy(s.text)) && /\b(?:we|we're|project|repo|repository|pull requests are)\b/i.test(s.text) && !/\b(?:if|unless|until|when|issues?|branch|backports?)\b|^\W*see\b/i.test(tidy(s.text))))
    ?? pick("step", says.filter((s) => { const t = tidy(s.text); return CLOSES.test(t) && STEP.test(t) && /\b(?:pull requests?|prs?)\b/i.test(t) && !/^\||\b(?:stale|inactiv\w*|abandon\w*|no response|days?|weeks?|AI|LLMs?|is merged|gets merged)\b/i.test(t); }))
    ?? pick("step", says.filter((s) => { const t = tidy(s.text); return CARRIES.test(t) && /\b(?:linked issue|pull requests?|prs?|accept a contribution)\b/i.test(t); }));
}

/** The labels that decide it, when the rule names one: those that get a pull request closed, and those an issue must have. */
export type LabelRule = { closes: string[]; needs: string[]; /** It asks for the label without saying that it closes the ones without. */ asks?: boolean };
const LABELS = String.raw`((?:[\w:*./-]+|and|or|,|\s)+?)`;
const CLOSED_WITH = new RegExp(String.raw`\bissues? (?:that (?:has|have|is|are) |labell?ed |tagged )?(?:with |marked )?(?:an? |the |any )${LABELS}\s*labels?\b`, "i");
const MUST_HAVE = new RegExp(String.raw`\bissues? (?:must|needs? to|has to|have to) (?:already )?(?:carry|have|bear|be given) (?:an? |the )?${LABELS}\s*label\b`, "i");
/** "PRs that aren't linked to an accepted issue are closed": the word before "issue" is the label, if the project has one by that name. */
const LINKED_TO = /\b(?:linked to|link(?:s|ing)? to|reference[sd]?|referencing|without|against)\s+(?:an? |the )(?:(?:linked|existing|open) )?(?!(?:linked|existing|open|related|corresponding|associated|github)\b)([\w:.-]+) issues?\b/i;
const labelNames = (m: RegExpExecArray | null) => (m?.[1] ?? "").split(/\s*(?:,|\bor\b|\band\b)\s*/i).map((n) => n.trim().toLowerCase()).filter((n) => n.length > 1 && !/\s/.test(n));
export function labelRule(gate: Gate | null): LabelRule {
  if (gate?.kind !== "step") return { closes: [], needs: [] };
  const carries = CARRIES.exec(gate.text)?.[1]?.trim().toLowerCase();
  if (carries) return { closes: [], needs: [carries], ...(CLOSES.test(gate.text) ? {} : { asks: true }) };
  const text = gate.text.replace(/["'“”`]/g, ""), sentences = text.split(/(?<=\.)\s+/);
  const unlinked = sentences.find((s) => CLOSES.test(s) && /\b(?:not|(?:are|is|do|does|have|has)n'?t|without|unless)\b/i.test(s) && LINKED_TO.test(s)), needs = [...labelNames(MUST_HAVE.exec(text)), ...labelNames(unlinked ? LINKED_TO.exec(unlinked) : null)];
  const closing = sentences.find((s) => CLOSES.test(s) && !/\b(?:without|missing|lacks?|don't|doesn't|not)\b/i.test(s));
  return { closes: closing ? labelNames(CLOSED_WITH.exec(closing)) : [], needs };
}
const hasLabel = (labels: string[], name: string) => labels.some((l) => (/[:*]$/.test(name) ? l.toLowerCase().startsWith(name.replace(/\*$/, "")) : l.toLowerCase() === name));

/** Why a pull request for an issue with these labels would be closed, or nothing. `all` is every label seen in the project, so a word that isn't one is ignored. */
export function barredBy(rule: LabelRule, labels: string[], all: string[]): string | undefined {
  const bad = labels.find((l) => rule.closes.some((n) => hasLabel([l], n)));
  if (bad) return `Labelled ${bad}, and this project closes pull requests for those. It can be fixed once a maintainer has sorted it.`;
  const need = rule.needs.filter((n) => hasLabel(all, n));
  return need.length && !need.some((n) => hasLabel(labels, n)) ? `It doesn't have the ${need.join(" or ")} label yet, and this project ${rule.asks ? "only takes" : "closes"} pull requests for issues ${rule.asks ? "that have it. Ask for it in the issue first" : "without it"}.` : undefined;
}

/**
 * Some issue forms say it outright: "I understand that the MLflow team implements the fix for this issue and that
 * community PRs for it are closed automatically."
 */
const FORM_BARS = /\b(?:community|external|outside|third[- ]party) (?:PRs?|pull requests?|contributions?)\b[^.\n]{0,60}\b(?:closed|not accepted|rejected|not (?:be )?(?:merged|reviewed))\b/i;
export function barredByForm(body: string | null): string | undefined {
  const said = (body ?? "").split("\n").find((l) => FORM_BARS.test(l) && !/^\s*[-*]\s*\[ \]/.test(l));
  return said ? `The project's own issue form says so: “${said.replace(/^\s*[-*]\s*(?:\[[xX]\]\s*)?/, "").trim()}”` : undefined;
}

/**
 * What a project asks of you before the pull request, when breaking it costs you the work: wait for a yes unless the
 * issue has a label, be assigned, review somebody else's change first, sign every commit. And the opposite, "you don't
 * need permission", which is worth knowing too.
 */
const WITHOUT = new RegExp(String.raw`\b(?:don't|do not|never|please avoid)\b[^.]{0,30}\b(?:PR|pull requests?|work|start\w*)\b[^.]{0,30}\bissues? (?:without|that (?:don't|do not|doesn't) have|not label\w* (?:with )?)\s*(?:an? |the )?([^.]{2,60}?)\s*labels?\b`, "i");
const BEFORE: RegExp[] = [
  /\b(?:a )?maintainers? (?:will )?(?:then )?assigns? (?:it|the issue|them) to you\b|\b(?:must|need to|have to|should) be assigned\b|\bonly (?:work on|open|submit)\b[^.]{0,60}\bassigned\b/i,
  /\bwait for (?:a |the )?maintainers?(?:'s)? (?:to )?(?:approv\w*|assign\w*|confirm\w*|go[- ]ahead)\b(?![^.]*\bnot\b)/i,
  /\breview (?:from|by) another contributor\b|\breview (?:someone|somebody) else's (?:pull request|PR)\b/i,
  /\b(?:at most|no more than|up to|keep to|limit\w* to|maximum of) \w+ open (?:pull requests?|PRs?)\b|\bone open (?:pull request|PR) at a time\b/i,
  /\b(?:say|explain|describe)\b[^.]{0,90}\bin your own words\b/i,
  /\bcommits? (?:must|need to|have to|should) be (?:\w+ )?(?:signed|verified)(?! off)\b|\b(?:GPG|SSH)[- ]sign\w*|\bverified signature/i,
];
const FREE = /\b(?:do not|don't) (?:need|have to)\b[^.]{0,30}\b(?:permission|assign\w*|approval)\b/i;
export type Claiming = { rules: Array<{ text: string; path: string; line: number }>; label: string | null; free: boolean };
export function claimingOf(docs: File[]): Claiming {
  const says = docs.filter((f) => GUIDE.test(f.path)).flatMap((f) => sentences(f, 1, false)).filter((s) => !s.code && s.text.length < 420 && !THEIRS.test(s.heading));
  const plain = says.map((s) => ({ s, t: tidy(s.text).replace(/\*\*/g, "").replace(/[\u2018\u2019]/g, "'") }));
  const label = plain.map(({ t }) => WITHOUT.exec(t.replace(/`/g, ""))?.[1]).find(Boolean)?.trim().toLowerCase() ?? null;
  const rules: Claiming["rules"] = [];
  for (const is of [WITHOUT, ...BEFORE]) {
    // The label rule already says to wait for a yes; the same thing said again further down adds nothing.
    if (is === BEFORE[1] && label) continue;
    const hit = plain.find(({ t }) => is.test(t.replace(/`/g, "")) && !FREE.test(t));
    if (hit && !rules.some((r) => r.line === hit.s.line)) rules.push({ text: hit.t.replace(/`/g, ""), path: hit.s.path, line: hit.s.line });
  }
  return { rules, label, free: !label && plain.some(({ t }) => FREE.test(t)) };
}
/** Why this issue needs a yes first, or nothing. A label the project doesn't use is ignored. */
export function askFirstFor(c: Claiming, labels: string[], all: string[]): string | undefined {
  const same = (l: string) => l.toLowerCase().replace(/[-_]/g, " ") === c.label!.replace(/[-_]/g, " ");
  return c.label && all.some(same) && !labels.some(same) ? `It doesn't have the ${c.label} label, and this project wants a maintainer's yes before a pull request for those.` : undefined;
}

/** reStructuredText writes a link in backticks too: `tox <https://tox.readthedocs.io>`_ */
const LINK = /<[\w./]*:|<https?:/, ONLY_DOCS = /\b(?:tox|nox)\b.*\s-[es]\s*(?!(?:py|test|unit)[\w.-]*\s*$)\S+\s*$/;
/** "make test WHAT=./pkg/kubelet" is the guide's example of one part. Without the example it's the whole suite. */
export const WHOLE = (c: string) => c.replace(/^((?:[^\s=]+=\S+\s+)*make\s[\w-]*test[\w-]*)(?:\s+[A-Z_]+=\S*)+$/, "$1");
/** A runner that lives in node_modules isn't a command until something calls it. */
const BARE = /^(?:vitest|jest|mocha)\b/;
/** The test command the guide gives, which beats a guess from the build files. A guide for two languages gives two, so the guess picks between them. */
export function testCommandIn(docs: File[], guess: string | null = null): string | null {
  const says = docs.filter((f) => GUIDE.test(f.path)).flatMap((f) => sentences(f, 1, false)).filter((s) => !THEIRS.test(s.heading));
  const cmds = says.flatMap((s) => (s.code ? [s.text.replace(/^[$>]\s*/, "")] : [...s.text.matchAll(/`([^`]+)`/g)].map((m) => m[1]!))).map((c) => c.replace(/\s+#.*$/, "").trim());
  const runs = cmds.map(WHOLE).filter((c) => !(BARE.test(c) && guess) && c.length < 110 && RUNS.test(c) && !ONE.test(c) && !LINK.test(c) && !ONLY_DOCS.test(c)), tool = guess?.split(" ")[0];
  return (/^(?:make|just|tox|nox)\b/.test(runs[0] ?? "") ? runs[0] : runs.find((c) => tool && c.split(/\s+/).includes(tool)) ?? runs[0]) ?? null;
}

/** What the project's rules say. Never null: when nothing is written down, that's the answer. */
export function ruleOf(docs: File[], project: Project | undefined, rule: Rule): Fact {
  const all = new Map([...docs, ...(project?.files ?? [])].map((f) => [f.path, f])), rankOf = (p: string) => (GUIDE.test(p) ? 1 + p.split("/").length : rule === "ai" && AI_PAGE.test(p) ? 0 : rule === "ai" && AGENTS.test(p) ? 6 : PR_TEMPLATE.test(p) ? (rule === "ai" || rule === "changelog" || rule === "agreement" ? 5 : 9) : DEV.test(p) ? 7 : /^readme/i.test(p) ? 8 : 99);
  const files = [...all.values()].filter((f) => rankOf(f.path) < 99), says = files.flatMap((f) => sentences(f, rankOf(f.path), /^readme/i.test(f.path) && rule !== "help"));
  if (rule === "permission") {
    const gate = gateOf([...all.values()]);
    if (gate) return { quotes: [{ heading: null, text: gate.text }], path: gate.path, lines: gate.lines, note: gate.kind === "shut" ? "So an issue is the way to help here, not a pull request" : "Do that first, even for a small fix" };
  }
  const found = (s: Said, text = tidy(s.lead ? `${s.lead} ${s.text}` : s.text)): Fact => ({ quotes: [{ heading: null, text }], path: s.path, lines: [s.line] });
  // Some guides are one line that sends you to the project's website, which isn't read here.
  const guide = files.find((f) => GUIDE.test(f.path)), away = guide && guide.text.length < 1500 ? /https?:\/\/[^\s)>\]"']*contribut[^\s)>\]"']*/i.exec(guide.text)?.[0] : undefined;
  const silent = (): Fact => ({ quotes: [], path: null, lines: [], note: away ? `Its contribution guide is somewhere else, and may say: ${away}` : `${guide ? "Nothing in its contribution guide" : `It has no contribution guide, and nothing in its ${files.some((f) => PR_TEMPLATE.test(f.path)) ? "pull request template" : "README"}`} ${SILENT[rule]}` });
  if (rule === "lint" || rule === "oneTest") {
    const cmds = says.flatMap((s) => (s.code ? [s.text.replace(/^[$>]\s*/, "")] : [...s.text.matchAll(/`{1,2}([^`]+)`{1,2}/g)].map((m) => m[1]!)).map((c) => ({ s, c: c.replace(/\s+#.*$/, "").trim() }))).filter(({ c, s }) => c.length < 110 && !THEIRS.test(s.heading));
    const hits = rule === "lint" ? cmds.flatMap(({ s, c }) => { const m = LINTS.exec(c)?.[1]?.trim(); return m && !/install/.test(m) ? [{ s, c: /^\S*(?:cd |&&)/.test(c) ? c : m, worth: 5 + (/lint/i.test(m) ? 2 : 0) + (/lint|style|format/i.test(s.heading) ? 1 : 0) }] : []; }) : cmds.filter(({ c }) => RUNS.test(c) && ONE.test(c) && !/<(?:https?:|\w+:)|\s--$/.test(c)).map((x) => ({ ...x, worth: 5 + (/\b(?:single|one|specific|individual|particular|subset|only)\b/i.test(says.find((y) => y.path === x.s.path && !y.code && x.s.line - y.line >= 0 && x.s.line - y.line < 6)?.text ?? "") ? 2 : 0) + (/test/i.test(x.s.heading) ? 1 : 0) }));
    const best = hits.sort((a, b) => b.worth - a.worth || a.s.rank - b.s.rank || a.s.line - b.s.line)[0];
    if (best) return found(best.s, best.c);
    if (rule === "lint") {
      for (const f of project?.files ?? []) {
        if (/^package\.json$/.test(f.path)) { const n = f.text.split("\n").findIndex((l) => /^\s*"lint"\s*:/.test(l)); if (n >= 0) return { quotes: [{ heading: null, text: `${project!.tree.some((t) => t.path === "pnpm-lock.yaml") ? "pnpm" : project!.tree.some((t) => t.path === "yarn.lock") ? "yarn" : "npm run"} lint` }], path: f.path, lines: [n + 1], note: "From its scripts. The guide doesn't mention it" }; }
        if (/^makefile$/i.test(f.path)) { const n = f.text.split("\n").findIndex((l) => /^(?:lint|format|fmt|style)\s*:/.test(l)); if (n >= 0) return { quotes: [{ heading: null, text: `make ${f.text.split("\n")[n]!.split(":")[0]!.trim()}` }], path: f.path, lines: [n + 1], note: "From its Makefile. The guide doesn't mention it" }; }
      }
      if (project?.tree.some((t) => t.path === ".pre-commit-config.yaml")) return { quotes: [{ heading: null, text: "pre-commit run --all-files" }], path: ".pre-commit-config.yaml", lines: [1], note: "It has a pre-commit setup, and this runs all of it. The guide doesn't mention it" };
      return silent();
    }
    const suite = project && testCommand(project)?.quotes[0]?.text, has = (n: RegExp) => project?.tree.some((t) => n.test(t.path)), main = project && languages(project.tree).shares[0]?.name, tool = (suite && ONE_BY_TOOL.find(([is]) => is.test(suite)))
      // "make test" hides the tool, so go by the file that names it, the main language's first.
      || ONE_BY_TOOL.find(([is]) => cmds.some(({ c }) => RUNS.test(c) && is.test(c))) || ONE_BY_TOOL.find(([, , t]) => (t === "Go" && main === "Go" && has(/^go\.mod$/)) || (t === "Cargo" && main === "Rust" && has(/^Cargo\.toml$/))) || ONE_BY_TOOL.find(([, , t]) => (t === "Go" && has(/^go\.mod$/)) || (t === "Cargo" && has(/^Cargo\.toml$/)) || (t === "Gradle" && has(/^gradlew$/)) || (t === "Maven" && has(/^pom\.xml$/)) || (t === "dotnet" && has(/^[^/]+\.(?:sln|slnx)$/)));
    return tool ? { quotes: [{ heading: null, text: tool[1] }], path: null, lines: [], note: `The docs don't show it. It tests with ${tool[2]}, and this is how ${tool[2]} runs one` } : silent();
  }
  // A link's address isn't something the guide says, except where the address is the answer.
  const best = says.filter((s) => (!AGENTS.test(s.path) || FOR_PEOPLE.test(s.text)) && !THEIRS.test(s.heading) && s.text.length < 420 && (!s.code || rule === "agreement")).map((s) => ({ s, worth: rule === "help" ? ((tidy(s.text).match(/[a-z]{2,}/gi)?.length ?? 0) > 1 ? FITS.help(s.text, s) : 0) : FITS[rule](tidy(s.lead ? `${s.lead} ${s.text}` : s.text), s) })).filter((x) => x.worth >= 3).sort((a, b) => b.worth - a.worth || a.s.rank - b.s.rank || a.s.line - b.s.line)[0];
  if (!best) return silent();
  // "Fixes go to master. Everything else goes to develop." Half of that sends someone the wrong way.
  const next = rule === "branch" && AIMED.test(tidy(best.s.text)) ? says[says.indexOf(best.s) + 1] : undefined;
  return next && next.path === best.s.path && next.line - best.s.line < 3 && (AIMED.exec(tidy(next.text))?.[1] ?? AIMED.exec(tidy(best.s.text))![1]) !== AIMED.exec(tidy(best.s.text))![1] ? { ...found(best.s, `${tidy(best.s.text)} ${tidy(next.text)}`), lines: [...new Set([best.s.line, next.line])] } : found(best.s);
}
