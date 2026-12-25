/**
 * What someone needs to know before a first pull request: which branch, whether
 * there's an agreement to sign, whether AI help is allowed, how to run the
 * linter or one test, whether to ask first, and where to get help. Word search
 * answers these with any page that says "pull request", so they are read from
 * the contribution guide and the pull request template. When neither says, the
 * answer is no, with what to do instead.
 */
import { testCommand, type Fact, type File, type Project } from "./project-facts";

export type Rule = "branch" | "agreement" | "ai" | "lint" | "oneTest" | "permission" | "changelog" | "help";

const OURS = String.raw`(?:pull[- ]?requests?|prs?|merge requests?|contribut\w*|patch(?:es)?|submit\w*|open source policy)`;
const ASKS: Array<[Rule, RegExp]> = [
  ["agreement", /\b(?:cla|dco|contributor licen[sc]e agreement|developer certificate of origin|sign(?:ed)?[- ]?off)\b/i],
  ["ai", new RegExp(String.raw`^(?=.*\b(?:ai|llms?|chatgpt|copilot|claude|cursor|codex|gemini|ai[- ]generated|vibe[- ]?cod\w+)\b)(?=.*\b(?:${OURS}|ai policy|policy on ai)\b)(?=(?:can|may|am|is|are|do|does|should|what|will|could)\b)`, "i")],
  ["changelog", /\b(?:need|have|should|must|do i|do we|add|write|update|where)\b.*\b(?:change ?log|news ?fragment|news (?:entry|file)|release notes?)\b(?!.*\b(?:latest|last|version)\b)/i],
  ["branch", new RegExp(String.raw`^(?:which|what|from which|against which|to which|on which)\b.*\bbranch\b.*(?:${OURS}|\b(?:target|against|base|start|fork|work|use|branch (?:from|off))\b)|^(?:which|what) (?:is the )?(?:base|target|default|right) branch\b|^(?:where|against what) (?:do|should) (?:i|we) (?:send|open|target|submit) (?:my |a |the )?${OURS}$`, "i")],
  ["oneTest", /\brun\b.*\b(?:single|one|individual|specific|particular|only one|just one)\b.*\btests?\b|\brun\b.*\btests?\b.*\b(?:only|individually|by name|one file|single file)\b/i],
  ["lint", /^(?:how (?:do|can|should) (?:i|we)|how to|what(?:'s| is) the command to) (?:run|use|start|format|lint|check)\b.{0,20}\b(?:lint(?:er|ers|ing)?|formatter|code style|style checks?|pre-?commit|(?:the|my) code)$|^(?:which|what) (?:linter|formatter|code style)\b/i],
  ["permission", /\b(?:ask|permission|assigned|assign|claim|tell (?:someone|anyone))\b.*\b(?:before|issue|start|work\w*|first)\b|\bjust (?:start|open)\b.*\b(?:issue|pull request|pr)\b/i],
  ["help", /^where (?:can|do|should|could) (?:i|we) (?:ask|get help|get support|go for help|talk|chat|post)\b(?!.*\b(?:config|setting|option|file|key|token)\b)|^(?:how|where) (?:do|can) (?:i|we) (?:get help|contact|reach)\b|^is there (?:a|an) (?:discord|slack|forum|chat|community|mailing list|matrix|gitter|irc)\b/i],
];
/** Which of these a question is. About the project's own rules, so "ask" and "branch" alone aren't enough. */
export function ruleAsked(question: string): Rule | null {
  const q = question.replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, " ").trim().replace(/[\s?.!\uff1f]+$/, "");
  return ASKS.find(([, is]) => is.test(q))?.[0] ?? null;
}

export const PR_TEMPLATE = /(?:^|\/)pull_request_template(?:\.(?:md|txt))?$|(?:^|\/)pull_request_template\/[^/]+\.md$/i;
const GUIDE = /(?:^|\/)(?:contributing|contribute|contributor[\w-]*|hacking)(?:\.(?:md|rst|txt|adoc))?$|(?:^|\/)(?:contributing|contributors?)\/[^/]+\.(?:md|rst|txt|adoc)$/i, DEV = /(?:^|\/)(?:develop(?:ment|ing|er)?|dev(?:-guide)?|building|testing)\.(?:md|rst|txt|adoc)$/i;
const ABOUT_US = /\b(?:contribut\w*|develop(?:ment|ing)|hacking|pull requests?|support|help|community|questions?|contact|chat|getting in touch|feedback|discuss\w*)\b/i;
/** A section for the people who cut releases, not for a newcomer. */
const THEIRS = /\b(?:releas(?:e|es|ing)|publish\w*|maintainers?|backport\w*|cherry|triag\w*|governance|for reviewers|merging|committers?)\b/i;

type Said = { text: string; line: number; path: string; heading: string; rank: number; code: boolean };
/** The guide as sentences, each with the line it starts on. Paragraphs are wrapped by hand in most of them. */
function sentences(f: File, rank: number, onlyAbout: boolean): Said[] {
  const out: Said[] = [], rows = f.text.split("\n"); let heading = "", code = false, held: Array<{ t: string; n: number }> = [];
  const flush = () => {
    if (!held.length) return;
    let all = ""; const at: number[] = [];
    for (const h of held) { const t = (all ? " " : "") + h.t; for (let i = 0; i < t.length; i++) at.push(h.n); all += t; }
    let from = 0;
    for (const m of [...all.matchAll(/(?<!\b(?:e\.g|i\.e|etc|vs|no|St|Dr))[.!?:](?:["'`*)\]]{0,3})(?=\s+(?:["'`*([_]{0,3}[A-Z0-9]))/g)].map((x) => x.index + x[0].length).concat(all.length)) {
      const t = all.slice(from, m).trim(); if (/\w{2}/.test(t)) out.push({ text: t, line: at[from + (all.slice(from, m).length - all.slice(from, m).trimStart().length)] ?? held[0]!.n, path: f.path, heading, rank, code: false }); from = m;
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
    if (h) { flush(); heading = h; return; }
    if (!l.trim() || /^([=\-~^"'*+#])\1{3,}\s*$/.test(l.trim()) || /^\s*(?:\.\. |:\w+: |\[[^\]]+\]:\s|\|\s*$)/.test(l)) { flush(); return; }
    if (!about()) return;
    const item = /^\s*(?:[-*+]|\d+[.)]|#\.)\s+(?:\[[ xX]\]\s*)?(.*)$/.exec(l) ?? /^\s*>\s?(?:\[!\w+\]\s*)?(.*)$/.exec(l);
    if (/^\s*(?:[-*+]|\d+[.)]|#\.)\s+/.test(l)) flush();
    held.push({ t: (item?.[1] ?? l).trim(), n: i + 1 });
  });
  flush();
  return out;
}

const tidy = (t: string) => t.replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\[([^\]]+)\](?:\([^)]*\)|\[[^\]]*\])/g, "$1").replace(/:(?:[a-z]+:)?[a-z]+:`~?([^`<]+?)(?:\s*<[^>]*>)?`/g, "$1").replace(/`([^`<]+?)\s*<https?:[^>]*>`__?/g, "$1").replace(/``/g, "`").replace(/<(https?:[^>]+)>/g, "$1").replace(/<\/?\w[^>]*>/g, "").replace(/\s+/g, " ").trim();

const NAMED = String.raw`(?:the |our |its )?(?:latest |current |default |upstream |project's |repository's )*[\`'"*]{0,3}(?:upstream\/|origin\/)?(main|master|dev|develop|development|next|staging|trunk|unstable|canary|edge|nightly|devel|v?\d+(?:\.\d+)?\.x)(?![\w/-])[\`'"*]{0,3}`;
const AIMED = new RegExp(String.raw`\b(?:against|target(?:s|ing|ed)?|pull requests? (?:to|on|into)|prs? (?:to|on|into)|merge[ds]? (?:in)?to|submitted to|based (?:on|off(?: of)?))\s+${NAMED}`, "i"), CUT = new RegExp(String.raw`\b(?:branch\w*|fork\w*|checkout|start\w*)\b.{0,60}?\b(?:from|off(?: of)?|on(?:to)?)\s+${NAMED}`, "i");
/** How well a sentence answers, 0 when it doesn't. */
const FITS: Record<Exclude<Rule, "lint" | "oneTest">, (t: string, s: Said) => number> = {
  branch: (t) => (AIMED.test(t) ? (/\b(?:pull requests?|prs?|changes|contributions?|submit\w*|patch\w*|features?|fix\w*)\b/i.test(t) ? 5 : 3) : CUT.test(t) ? 3 : 0),
  agreement: (t, s) => (/contributor licen[sc]e agreement|\bI?CLA\b|sign(?:ed)?-off|\bsign off (?:your|all|each|every|commits)\b|\bDCO\b|developer certificate/i.test(t) ? 1 + (/\b(?:must|need|required?|sign|complete|submit|accompanied|agree|accept|please|before|ask(?:ed)?|we use|made under)\b/i.test(t) ? 3 : 0) + (/\b(?:before|must|need|accompanied|required)\b/i.test(t) ? 1 : 0) - (/\b(?:corporate|employer|company|grants?|ensures?)\b/i.test(t) ? 1 : 0) - (/^signed-off-by:/i.test(t) || s.code ? 2 : 0) : 0),
  ai: (t, s) => (/\b(?:AI|A\.I\.|LLMs?|ChatGPT|Copilot|agentic|generative)\b/.test(t) && !/\b(?:api key|model|provider|sdk|prompt|server)\b/i.test(t) ? 1 + (/\b(?:welcome|disclos\w*|not accept\w*|must|allow\w*|prohibit\w*|responsib\w*|ban\w*|do not|don't|never|reject\w*|close[ds]?|used|using|own|understand|not permitted|policy)\b/i.test(t) ? 3 : 0) + (/\b(?:AI|LLM)\b/.test(s.heading) ? 1 : 0) + (/\b(?:welcome|disclosed?|not accept(?:ed)?|prohibit(?:ed)?|bann?(?:ed)?|not allow(?:ed)?|allowed|do not submit)\b/i.test(t) ? 2 : 0) - (/^\W*no AI\b/i.test(t) ? 4 : 0) : 0),
  permission: (t) => {
    const work = /\b(?:issues?|work\w*|cod(?:e|ing)|start\w*|pull requests?|prs?|chang\w*|features?|implement\w*|fix\w*)\b/i.test(t); if (!work) return 0;
    if (/\b(?:do(?:n't| not) need|no need|not necessary|needn't|not required|without)\b.{0,40}\b(?:ask\w*|permission|assign\w*|claim\w*|wait\w*)\b/i.test(t)) return 7;
    if (/\b(?:claim|assign(?:ed)?|comment on)\b.{0,50}\b(?:issue|it|yourself|you|before)\b/i.test(t) && /\b(?:before|please|should|must|only|need)\b/i.test(t)) return 5;
    if (/\b(?:before|first|prior to)\b/i.test(t) && /\b(?:open(?:ing)?|creat(?:e|ing)|fil(?:e|ing)|rais(?:e|ing)|start(?:ing)?)\s+(?:(?:an?|the|new|github|a new)\s+)*(?:issue|discussion|ticket)\b|\bdiscuss(?:ed)?\b(?! board)|\bask\b(?! you)/i.test(t) && !/\bquestion\b|\bautomatically\b|\bbefore (?:you )?(?:creat|open|submit|fil)\w* (?:an? |the )?(?:new )?issue\b/i.test(t)) return 4;
    return 0;
  },
  changelog: (t) => (/\b(?:change ?logs?|changes\.(?:md|rst|txt)|news ?fragments?|towncrier|changesets?|news (?:entry|file)|news\.(?:rst|md))\b/i.test(t) && /\b(?:add|write|creat\w*|updat\w*|includ\w*|entry|run|new|note)\b/i.test(t) && !/\b(?:release|generates?|generated|automatic\w*|tag)\b/i.test(t) ? 3 + (/\b(?:must|should|please|need|required|for (?:every|any|each)|don't|do not)\b/i.test(t) ? 1 : 0) + (/\bentry|fragment|changeset\b/i.test(t) ? 1 : 0) : 0),
  help: (t) => (/\b(?:discord|slack|github discussions|discussions? (?:page|board|tab|forum)|discussions(?= (?:for|to)\b)|mailing list|forums?|matrix|zulip ?chat|gitter|keybase|irc|telegram|google groups?|subreddit|chat room|office hours)\b|\bStack ?Overflow\b|\bstackoverflow\.com|\/discussions\b/i.test(t.replace(/\bstack overflow\b/g, "")) && /\b(?:questions?|help|ask|support|join|chat|talk|discuss|community|reach|contact|stuck|hang out|find us)\b/i.test(t) ? 3 + (/\b(?:questions?|help|ask|stuck|support)\b/i.test(t) ? 2 : 0) - (t.length > 260 ? 1 : 0) : 0),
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
const ONE = /(?:::\w|(?:^|\s)-k\s|\s-run[= ]\S|\s--?t(?:ests?|estNamePattern)?[= ]\S|--filter|-E ['"]|\btest\s+[\w/.-]+[/.]\w|pytest\s+\S*[/.]\w|go test \.?\/?\w+\/|cargo test (?!-)\w|<\S*(?:test|file|name|path)\S*>|TEST=|test[_-]?(?:name|file)\b|\w+_test\.\w+|\.test\.\w+|\.spec\.\w+|\[\w+\])/i;
const RUNS = /^(?:[A-Z_]+=(?:"[^"]*"|\S+)\s+)*(?:cd \S+ && )?(?:(?:uv run|poetry run|pipenv run|hatch run|bundle exec|python3? -m|npx|sudo|\.\/(?:\w+\/)*|tools\/|vendor\/bin\/)\s*)?(?:pytest|tox|nox|unittest|jest|vitest|mocha|(?:npm|pnpm|yarn|bun) (?:run )?test\w*|go test|cargo (?:nextest run|test)|gradlew? \S*test|mvnw? \S*test|dotnet test|rspec|rake (?:test|spec)|ctest|phpunit|mix test|swift test|make \S*test|runtests|test-(?:backend|js))(?![-:]|\w*\.dev)(?=[\s\w]|$)/i;
/** One test, the way each tool does it. */
const ONE_BY_TOOL: Array<[RegExp, string, string]> = [
  [/\bpytest\b/, "pytest path/to/test_file.py::test_name", "pytest"], [/\bcargo\b/, "cargo test part_of_the_test_name", "Cargo"], [/\bgo test\b/, "go test ./path/to/package -run TestName", "Go"], [/\bdotnet test\b/, "dotnet test --filter TestName", "dotnet"],
  [/\bgradlew?\b/, "./gradlew test --tests \"ClassName.testName\"", "Gradle"], [/\bmvnw?\b/, "mvn test -Dtest=ClassName#testName", "Maven"], [/\brspec\b/, "bundle exec rspec spec/path_spec.rb:42", "RSpec"], [/\bctest\b/, "ctest -R part_of_the_test_name", "CTest"], [/\bphpunit\b/, "vendor/bin/phpunit --filter testName", "PHPUnit"], [/\bmix test\b/, "mix test test/path_test.exs:42", "Mix"], [/\bswift test\b/, "swift test --filter TestName", "Swift"],
];

/** What the project's rules say. Never null: when nothing is written down, that's the answer. */
export function ruleOf(docs: File[], project: Project | undefined, rule: Rule): Fact {
  const all = new Map([...docs, ...(project?.files ?? [])].map((f) => [f.path, f])), rankOf = (p: string) => (GUIDE.test(p) ? 1 + p.split("/").length : PR_TEMPLATE.test(p) ? (rule === "ai" || rule === "changelog" || rule === "agreement" ? 5 : 9) : DEV.test(p) ? 7 : /^readme/i.test(p) ? 8 : 99);
  const files = [...all.values()].filter((f) => rankOf(f.path) < 99), says = files.flatMap((f) => sentences(f, rankOf(f.path), /^readme/i.test(f.path) && rule !== "help"));
  const found = (s: Said, text = tidy(s.text)): Fact => ({ quotes: [{ heading: null, text }], path: s.path, lines: [s.line] });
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
    const suite = project && testCommand(project)?.quotes[0]?.text, has = (n: RegExp) => project?.tree.some((t) => n.test(t.path)), tool = suite ? ONE_BY_TOOL.find(([is]) => is.test(suite)) : ONE_BY_TOOL.find(([, , t]) => (t === "Go" && has(/^go\.mod$/)) || (t === "Cargo" && has(/^Cargo\.toml$/)) || (t === "Gradle" && has(/^gradlew$/)) || (t === "Maven" && has(/^pom\.xml$/)) || (t === "dotnet" && has(/^[^/]+\.(?:sln|slnx)$/)));
    return tool ? { quotes: [{ heading: null, text: tool[1] }], path: null, lines: [], note: `The docs don't show it. It tests with ${tool[2]}, and this is how ${tool[2]} runs one` } : silent();
  }
  // A link's address isn't something the guide says, except where the address is the answer.
  const best = says.filter((s) => !THEIRS.test(s.heading) && s.text.length < 420 && (!s.code || rule === "agreement")).map((s) => ({ s, worth: rule === "help" ? ((tidy(s.text).match(/[a-z]{2,}/gi)?.length ?? 0) > 1 ? FITS.help(s.text, s) : 0) : FITS[rule](tidy(s.text), s) })).filter((x) => x.worth >= 3).sort((a, b) => b.worth - a.worth || a.s.rank - b.s.rank || a.s.line - b.s.line)[0];
  if (!best) return silent();
  // "Fixes go to master. Everything else goes to develop." Half of that sends someone the wrong way.
  const next = rule === "branch" && AIMED.test(tidy(best.s.text)) ? says[says.indexOf(best.s) + 1] : undefined;
  return next && next.path === best.s.path && next.line - best.s.line < 3 && (AIMED.exec(tidy(next.text))?.[1] ?? AIMED.exec(tidy(best.s.text))![1]) !== AIMED.exec(tidy(best.s.text))![1] ? { ...found(best.s, `${tidy(best.s.text)} ${tidy(next.text)}`), lines: [...new Set([best.s.line, next.line])] } : found(best.s);
}
