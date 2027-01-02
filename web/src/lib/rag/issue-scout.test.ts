import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { shippedFix,
  buildGuide,
  extractRepro,
  isTestPath,
  issueFeatures,
  locateFiles,
  rankIssues,
  suggestTestFile,
  type ScoutIssue,
  issuesFixedBy,
  isCodePath,
  isProgramOutput,
  issueKind,
  leadsFromCode,
} from "./issue-scout.ts";

const NOW = new Date("2026-12-16T00:00:00Z");

function issue(over: Partial<ScoutIssue>): ScoutIssue {
  return {
    number: 1,
    title: "Something",
    body: "",
    url: "https://github.com/o/r/issues/1",
    labels: [],
    comments: 2,
    createdAt: "2026-12-01T00:00:00Z",
    updatedAt: "2026-12-10T00:00:00Z",
    assignees: [],
    author: "reporter",
    ...over,
  };
}

const GOOD_REPORT = `### Describe the bug
Parsing an empty header crashes.

### Steps to reproduce
1. Install v2.3.0
2. Run \`parse_headers("")\`

### Expected behavior
An empty dict.

### Actual behavior
\`\`\`
Traceback (most recent call last):
  File "/usr/lib/python3.12/site-packages/httpkit/headers.py", line 41, in parse_headers
IndexError: list index out of range
\`\`\`

- Python: 3.12.1
- OS: macOS 15
`;

const FILES = [
  "src/httpkit/__init__.py",
  "src/httpkit/headers.py",
  "src/httpkit/client.py",
  "tests/test_headers.py",
  "tests/test_client.py",
  "docs/index.md",
];

describe("extractRepro", () => {
  it("pulls steps, expected, actual, errors and environment from a template report", () => {
    const r = extractRepro(GOOD_REPORT);
    assert.deepEqual(r.steps, ["Install v2.3.0", 'Run `parse_headers("")`']);
    assert.match(r.expected!, /empty dict/);
    assert.ok(r.errors.some((e) => e.startsWith("IndexError")));
    assert.ok(r.errors.some((e) => e.startsWith("Traceback")));
    assert.ok(r.environment.some((e) => /Python: 3\.12\.1/.test(e)));
    assert.deepEqual(r.missing, []);
  });

  it("lists exactly what a vague report is missing instead of guessing", () => {
    const r = extractRepro("It doesn't work sometimes, please fix.");
    assert.equal(r.steps.length, 0);
    assert.deepEqual(r.missing, [
      "steps or a code snippet that triggers the problem",
      "what the reporter expected to happen",
      "what actually happened (an error message or wrong output)",
      "versions (the library, runtime and OS)",
    ]);
  });

  it("handles a null body and ignores HTML template comments", () => {
    assert.equal(extractRepro(null).missing.length, 4);
    const r = extractRepro("<!-- ### Steps to reproduce\n1. fill me in -->\nnothing");
    assert.equal(r.steps.length, 0);
  });
});

describe("issueFeatures", () => {
  it("detects claims, linked fixes and blocking labels", () => {
    const claimed = issueFeatures(issue({ commentBodies: ["Hi! Can I work on this?"] }), NOW);
    assert.equal(claimed.claimed, true);
    const assigned = issueFeatures(issue({ assignees: ["someone"] }), NOW);
    assert.equal(assigned.claimed, true);
    const fixed = issueFeatures(issue({ commentBodies: ["This should be fixed by #812"] }), NOW);
    assert.equal(fixed.likelyHasFix, true);
    const blocked = issueFeatures(issue({ labels: ["needs design"] }), NOW);
    assert.equal(blocked.blocked, true);
    assert.equal(issueFeatures(issue({}), NOW).claimed, false);
  });
});

describe("shippedFix", () => {
  const says = (...c: Array<[string, boolean]>) => shippedFix({ commentBodies: c.map(([b]) => b), byMaintainer: c.map(([, m]) => m) });
  /** Shapes taken from real threads: fsspec/gcsfs, tronweb3, nauthilus, reolink-cli, ONLYOFFICE, acme.sh, PowerToys. */
  it("sees that a maintainer says the fix has shipped", () => {
    for (const said of [
      "The chunk alignment fix (rounding non-final chunks) was added in #894 (for #886)\nand shipped in example 2026.6.0 through 2026.10.1 and main.",
      "Thanks for the report. The issues described here have been fixed in v1.3.5.",
      "This was fixed in #520 and first released in v4.3.0.",
      "Fixed in 3f2a9bc.",
      "Please upgrade to 0.24.3 and rerun the same search. Leaving this open until you confirm.",
      "This is fixed in the images 10.0.5-1: the proxy now treats wss as https.",
      "It's fixed in the dev branch, please try it.",
      "Could you try the 0.103 preview and let us know whether it works?",
    ]) assert.ok(says([said, true]), said);
  });
  it("keeps the version in the quote", () => {
    const said = "The chunk alignment fix (rounding non-final chunks in `File._upload_chunk`\ndown to multiples of 256 KiB) was added in #894 (for #886) and shipped in\n`example` 2026.6.0 through 2026.10.1 and `main`:";
    assert.match(says([said, true])!, /2026\.6\.0 through 2026\.10\.1/);
  });
  it("isn't fooled by the look-alikes", () => {
    for (const said of [
      "The failing test was added in #4410 (commit 1a2b3c4). Could you take a look?",
      "This will be fixed in 2.4.0.",
      "This isn't fixed in 2.3.1 yet.",
      "I can reproduce this on 3.12.1 and on main.",
      "Happy to review a fix. It started in 1.8.0.",
      "```\nfixed in 1.2.3\n```\nIs this from your changelog?",
    ]) assert.equal(says([said, true]), null, said);
    assert.equal(says(["I fixed this in 2.1.0 by adding a middleware to my config", false]), null, "a user's workaround");
  });
  it("believes the person who came back and said it still happens", () => {
    assert.equal(says(["Fixed in v2.0.1, please upgrade.", true], ["Upgraded, still happening on 2.0.1 for me.", false]), null);
    assert.ok(says(["Still seeing this.", false], ["Fixed in v2.0.1, please upgrade.", true]));
  });
  it("keeps it out of the picks and quotes the maintainer", () => {
    const [s] = rankIssues([issue({ comments: 1, commentBodies: ["Fixed in v2.0.1. Could you confirm?"], byMaintainer: [true] })], null, {}, NOW);
    assert.equal(s!.pickable, false);
    assert.match(s!.reasons.map((r) => r.text).join(" "), /already fixed: “Fixed in v2\.0\.1\.”/);
  });
});

describe("rankIssues", () => {
  const profile = {
    login: "me",
    languages: { Python: 80, TypeScript: 20 },
    mergedPrTitles: ["fix(headers): handle empty header values in parser", "docs: typo"],
    mergedPrCount: 6,
  };
  const repoLang = { Python: 95, Shell: 5 };

  it("puts a reproducible bug that matches the person's history first", () => {
    const ranked = rankIssues(
      [
        issue({ number: 2, title: "Feature: support HTTP/3", body: "Would be nice.", labels: ["enhancement"] }),
        issue({ number: 3, title: "parse_headers crashes on empty header", body: GOOD_REPORT, labels: ["bug"] }),
      ],
      profile,
      repoLang,
      NOW,
    );
    assert.equal(ranked[0]!.issue.number, 3);
    const why = ranked[0]!.reasons.map((r) => r.text).join(" ");
    assert.match(why, /bug/);
    assert.match(why, /enough to reproduce/);
    assert.match(why, /python/i);
    assert.match(why, /merged before/);
  });

  it("never ranks a claimed or already-fixed issue above a pickable one", () => {
    const ranked = rankIssues(
      [
        issue({ number: 4, title: "parse_headers crashes", body: GOOD_REPORT, labels: ["bug"], assignees: ["other"] }),
        issue({ number: 5, title: "Docs typo in README", body: "Typo." }),
      ],
      profile,
      repoLang,
      NOW,
    );
    assert.equal(ranked[0]!.issue.number, 5);
    assert.equal(ranked[1]!.pickable, false);
    assert.ok(ranked[1]!.reasons.some((r) => r.sign === "-" && /Assigned/.test(r.text)));
  });

  it("says when the repo's language is outside the person's work", () => {
    const ranked = rankIssues([issue({ title: "x" })], { ...profile, languages: { Go: 1 } }, repoLang, NOW);
    assert.ok(ranked[0]!.reasons.some((r) => r.sign === "-" && /python/i.test(r.text)));
  });

  it("works without a profile (anonymous visitor) and is deterministic", () => {
    const input = [issue({ number: 7 }), issue({ number: 6 })];
    const a = rankIssues(input, null, repoLang, NOW).map((s) => s.issue.number);
    const b = rankIssues(input, null, repoLang, NOW).map((s) => s.issue.number);
    assert.deepEqual(a, b);
    assert.deepEqual(a, [6, 7]);
  });
});

describe("locateFiles", () => {
  it("maps a site-packages stack-trace path back to the repo file", () => {
    const leads = locateFiles({ title: "parse_headers crashes", body: GOOD_REPORT }, FILES);
    assert.equal(leads[0]!.path, "src/httpkit/headers.py");
    assert.equal(leads[0]!.strength, "trace");
  });

  it("uses named paths and backticked symbols, and never suggests a test file as the source", () => {
    const leads = locateFiles({ title: "Timeout ignored", body: "In `client.py` the `Client.close()` call leaks." }, FILES);
    assert.equal(leads[0]!.path, "src/httpkit/client.py");
    assert.ok(leads.every((l) => !isTestPath(l.path)));
  });

  it("returns weak lexical leads only when nothing explicit exists, and labels them weak", () => {
    const leads = locateFiles({ title: "headers wrong", body: "no details" }, FILES);
    assert.equal(leads[0]!.path, "src/httpkit/headers.py");
    assert.equal(leads[0]!.strength, "lexical");
    assert.match(leads[0]!.why, /weak lead/);
  });

  it("returns nothing rather than guessing when no evidence lines up", () => {
    assert.deepEqual(locateFiles({ title: "Please add dark mode", body: "" }, FILES), []);
  });
});

describe("what an issue form adds by itself", () => {
  const FORM = "In production the CSS chunks load in the wrong order, because `manifest.json` lists them late.\nSet `sourcemap` to `true` in `index.html`.\n\n### Validations\n- [x] Follow our [Code of Conduct](https://github.com/vitejs/vite/blob/main/CODE_OF_CONDUCT.md)\n- [x] Read the [Contributing Guidelines](https://github.com/vitejs/vite/blob/main/CONTRIBUTING.md).\n";
  const VITE = ["CODE_OF_CONDUCT.md", "CONTRIBUTING.md", "packages/vite/misc/true.js", "packages/vite/src/node/plugins/css.ts", "packages/vite/src/node/plugins/html.ts", "packages/vite/src/node/plugins/json.ts", "packages/vite/src/node/security.ts", "playground/css/order.js"];
  it("doesn't take its checklist, a literal or another file's ending for a name", () => {
    assert.deepEqual(locateFiles({ title: "CSS bundle order is incorrect", body: FORM }, VITE).map((l) => l.path), []);
  });
  it("still offers those pages when the pages are what's wrong", () => {
    assert.deepEqual(locateFiles({ title: "docs: a broken link in the guide", body: "It's in `CONTRIBUTING.md`." }, VITE).map((l) => l.path), ["CONTRIBUTING.md"]);
  });
  it("keeps code that shares a name with one", () => {
    assert.equal(locateFiles({ title: "The host check is skipped", body: "See `security.ts`." }, VITE)[0]?.path, "packages/vite/src/node/security.ts");
  });
});

describe("test files", () => {
  it("recognises test paths across ecosystems", () => {
    for (const p of ["tests/test_x.py", "src/a.test.ts", "pkg/x_test.go", "__tests__/a.js", "spec/b_spec.rb"]) assert.equal(isTestPath(p), true, p);
    for (const p of ["src/testing_utils.py", "src/latest.ts", "contest/x.go"]) assert.equal(isTestPath(p), false, p);
  });

  it("suggests the test file named after the source file", () => {
    assert.equal(suggestTestFile("src/httpkit/headers.py", FILES), "tests/test_headers.py");
    assert.equal(suggestTestFile("src/httpkit/__init__.py", FILES), null);
  });
});

describe("buildGuide", () => {
  it("writes a reproduce → failing test → look here → fix plan from the issue's own evidence", () => {
    const [scored] = rankIssues([issue({ title: "parse_headers crashes", body: GOOD_REPORT, labels: ["bug"] })], null, {}, NOW);
    const leads = locateFiles(scored!.issue, FILES);
    const guide = buildGuide(scored!, leads, FILES, "pytest");
    assert.deepEqual(guide.map((g) => g.title), ["Get the tests running first", "Reproduce it by hand", "Turn it into a failing test", "Where to look", "Fix, then prove it"]);
    assert.match(guide[0]!.detail, /`pytest`/);
    assert.match(guide[1]!.detail, /Install v2\.3\.0/);
    assert.match(guide[1]!.detail, /IndexError|Traceback/);
    assert.match(guide[2]!.detail, /tests\/test_headers\.py/);
    assert.match(guide[2]!.detail, /empty dict/);
    assert.match(guide[3]!.detail, /src\/httpkit\/headers\.py/);
    assert.match(guide[4]!.detail, /Fixes #1/);
  });

  it("marks steps it can't back with evidence as missing and tells you what to ask for", () => {
    const [scored] = rankIssues([issue({ title: "flaky", body: "it breaks" })], null, {}, NOW);
    const guide = buildGuide(scored!, [], FILES, null);
    assert.equal(guide[0]!.evidence, "missing");
    assert.equal(guide[1]!.evidence, "missing");
    assert.match(guide[1]!.detail, /ask the reporter/);
    assert.equal(guide[3]!.evidence, "missing");
  });
});

// Found by running a real report (pytest #8317) through the scout.
describe("a report with a traceback and a separate recipe", () => {
  const trace = "```\n>       self._accessor.mkdir(self, mode)\nE       FileNotFoundError: [WinError 3] cannot find the path\n\nlib/pathlib.py:1266: FileNotFoundError\n```";
  const body = `Fails on my Windows 10 machine:\n\n${trace}\n\nAlso with pytest 6.2.2 using these:\n\n\`\`\`\nset LOGNAME=a\\b\npy.test test_tmp.py\n\`\`\`\n`;
  it("runs the recipe and keeps the traceback as what you should see", () => {
    const r = extractRepro(body);
    assert.deepEqual(r.codeBlocks, ["set LOGNAME=a\\b\npy.test test_tmp.py"]);
    assert.equal(r.outputs.length, 1);
    assert.deepEqual(r.errors, ["FileNotFoundError: [WinError 3] cannot find the path"]);
    assert.deepEqual(r.environment, ["Windows 10", "pytest 6.2.2"]);
    assert.deepEqual(r.missing, ["what the reporter expected to happen"]);
  });
  it("does not treat code that raises or catches as output", () => {
    const code = "try:\n    run()\nexcept ValueError:\n    raise RuntimeError('no')";
    assert.deepEqual(extractRepro(`\`\`\`python\n${code}\n\`\`\``).codeBlocks, [code]);
  });
  it("asks for steps when a traceback is all there is", () => {
    assert.ok(extractRepro(trace).missing.some((m) => m.startsWith("steps")));
  });
  it("puts the source file before the page that documents it", () => {
    const leads = locateFiles({ title: "tmpdir creation fails", body: null }, ["doc/en/tmpdir.rst", "src/_pytest/tmpdir.py"]);
    assert.deepEqual(leads.map((l) => l.path), ["src/_pytest/tmpdir.py", "doc/en/tmpdir.rst"]);
  });
});

describe("issues someone is already fixing", () => {
  it("reads the issues a pull request is for, not the ones it mentions", () => {
    assert.deepEqual(issuesFixedBy({ title: "Headers equality", body: "Fixes #3899. Similar in spirit to #12." }), [3899]);
    assert.deepEqual(issuesFixedBy({ title: "Fix lookups and equality (#3898, #3899)", body: null }), [3898, 3899]);
    assert.deepEqual(issuesFixedBy({ title: "x", body: "closes https://github.com/pytest-dev/pytest/issues/15180" }), [15180]);
    assert.deepEqual(issuesFixedBy({ title: "x", body: "This fixes issue #7 and #8" }), [7, 8]);
    assert.deepEqual(issuesFixedBy({ title: "x", body: "<!-- Fixes #1234 -->\nSee the comment in issue #55" }), []);
  });

  const issue = (over: object) => ({ number: 1, title: "parse crashes on empty input", body: "", url: "u", labels: ["bug"], comments: 0, createdAt: "2026-12-20T00:00:00Z", updatedAt: "2026-12-20T00:00:00Z", assignees: [], author: "a", ...over });
  const now = new Date("2026-12-23T00:00:00Z");

  it("takes an issue with an open pull request out of the running, and says which", () => {
    const [free, taken] = rankIssues([issue({ number: 2, openFix: { number: 9, url: "p", count: 3 } }), issue({ number: 3 })], null, {}, now);
    assert.equal(free!.issue.number, 3);
    assert.equal(taken!.pickable, false);
    assert.match(taken!.reasons.map((r) => r.text).join(" "), /3 pull requests are already open for it, the newest #9/);
  });

  it("warns when the reporter offers the fix, but not over an unticked box in a template", () => {
    const said = (body: string) => rankIssues([issue({ body })], null, {}, now)[0]!.reasons.some((r) => /ask in the thread/.test(r.text));
    assert.equal(said("I can open a PR for this if you like."), true);
    // A fix that's already written is more than an offer: see issue-real-run.test.ts.
    assert.equal(rankIssues([issue({ body: "I have a fix with a test and can open a PR." })], null, {}, now)[0]!.pickable, false);
    assert.equal(said("- [x] I'm willing to submit a PR"), true);
    assert.equal(said("- [ ] I'm willing to submit a PR"), false);
    // How people really put it, in 4,339 reports from 60 projects.
    for (const b of ["I would be happy to submit a PR to fix this.", "Splitting on `;` would fix it. Happy to send a PR.", "I would be happy to implement the fix once assigned.", "I\u2019d be happy to contribute a PR.", "I\u2019m interested in contributing a fix, and would like some guidance on where to start.", "### Would you like to implement a fix?\n\nYes"]) assert.equal(said(b), true, b);
    for (const b of ["### Would you like to implement a fix?\n\nNo", "### Would you like to implement a fix?\n\n_No response_", "<!-- Happy to send a PR? Say so. -->", "Would be great if somebody could send a PR.", "We are happy to review a PR."]) assert.equal(said(b), false, b);
  });

  it("puts an issue set aside for newcomers first for someone new", () => {
    const set = [issue({ number: 5 }), issue({ number: 6, labels: ["good first issue"] })];
    const first = (merged: number) => rankIssues(set, { login: "x", languages: {}, mergedPrTitles: [], mergedPrCount: merged }, {}, now)[0]!.issue.number;
    assert.equal(first(0), 6);
    assert.equal(first(40), 5);
  });

  it("never sends anyone to a layout file, or tells them to test next to one", () => {
    const files = ["examples/keyboard/numeric.json", "kivy/uix/settings.py", "kivy/uix/slider.py"];
    const report = issue({ title: "Can't set numeric settings value below 0.0001" });
    assert.deepEqual(locateFiles(report, files).map((l) => l.path), ["kivy/uix/settings.py"]);
    assert.equal(isCodePath("kivy/data/keyboards/en_US.json"), false);
  });
});

describe("what someone new is offered first", () => {
  const now = new Date("2026-12-23T00:00:00Z");
  const issue = (number: number, labels: string[], updatedAt = "2026-12-20T00:00:00Z") => ({ number, title: "parse crashes", body: "", url: "u", labels, comments: 0, createdAt: "2020-01-01T00:00:00Z", updatedAt, assignees: [], author: "a" });
  const order = (first: boolean, ...set: ReturnType<typeof issue>[]) => rankIssues(set, null, {}, now, first).map((s) => s.issue.number);

  it("prefers a recent bug to an easy one nobody has touched in three years", () => {
    assert.deepEqual(order(true, issue(1, ["easy", "bug"], "2023-11-01T00:00:00Z"), issue(2, ["bug"])), [2, 1]);
    assert.deepEqual(order(true, issue(1, ["easy", "bug"]), issue(2, ["bug"])), [1, 2]);
  });
  it("doesn't start them on one labelled hard, though it stays open to others", () => {
    assert.deepEqual(order(true, issue(1, ["bug", "help wanted", "Hard"]), issue(2, ["bug"])), [2, 1]);
    assert.deepEqual(order(false, issue(1, ["bug", "help wanted", "Hard"]), issue(2, ["bug"])), [1, 2]);
  });
  it("knows a notebook's traceback is output, not something to run", () => {
    assert.equal(isProgramOutput("---------------------------\nAttributeError                            Traceback (most recent call last)\n--> 374         all_columns = X.columns"), true);
    assert.equal(isProgramOutput("from sklearn import x\nx.fit()"), false);
  });
});

// Found on 25 December 2026 by running the live finder on urwid and pytest.
describe("an issue that isn't a bug", () => {
  const now = new Date("2026-12-23T00:00:00Z");
  const make = (title: string, labels: string[] = [], over: object = {}) => ({ number: 1, title, body: "", url: "u", labels, comments: 0, createdAt: "2026-12-20T00:00:00Z", updatedAt: "2026-12-20T00:00:00Z", assignees: [], author: "a", ...over });

  it("goes by the title's tag before a word further on", () => {
    const kinds: Array<[string, string[], string]> = [
      ["[Feature] Optional portable Edit regression traces", [], "feature"],
      ["DOC: Broken links in documentation", ["Docs"], "docs"],
      ["[Doc]: Broken links to fix in docs", ["Documentation"], "docs"],
      ["[Bug]: The width of arrow is wrong", ["Documentation"], "bug"],
      ["BUG: Scatter plot has a hardcoded default value", ["Enhancement"], "bug"],
      ["Tooltip has no grey background", ["bug", "enhancement"], "bug"],
      ["Full diff thinks ANY fails equality check", ["type: enhancement"], "feature"],
      ["[Question] A better approach for keypress?", ["Feature"], "question"],
      ["🚀 Roadmap", [], "feature"],
      ["Animation.cancel_all(None, property) crashes in a Sequence", [], "bug"],
      ["Helper function returns the wrong value", [], "bug"],
      ["Document upload times out", [], "unclear"],
      ["Featured images are cropped", [], "unclear"],
    ];
    for (const [title, labels, kind] of kinds) assert.equal(issueKind({ title, labels }), kind, title);
  });

  it("never calls a request a bug, and puts real bugs first for someone new", () => {
    const [first, second] = rankIssues([make("[Feature] Portable regression traces", [], { number: 1 }), make("parse crashes", [], { number: 2 })], null, {}, now, true);
    assert.equal(first!.issue.number, 2);
    const said = second!.reasons.map((r) => r.text).join(" ");
    assert.doesNotMatch(said, /It's a bug|steps or a code snippet/);
    assert.match(said, /asks for something new/);
  });

  it("asks before building a request, unless a label already says yes", () => {
    const plan = (labels: string[]) => buildGuide(rankIssues([make("[Feature] deque support", labels)], null, {}, now)[0]!, [], [], "pytest");
    assert.equal(plan([])[0]!.title, "Ask before you build");
    assert.equal(plan(["help wanted"])[0]!.title, "Say how you'd do it");
    assert.ok(plan([]).every((g) => !/reproduc/i.test(g.title + g.detail)));
  });

  it("sends a docs issue to the page, not to a failing test", () => {
    const report = make("DOC: broken links in install guide", ["Docs"]), files = ["pkg/install.py", "doc/install.rst"];
    const leads = locateFiles(report, files);
    assert.equal(leads[0]!.path, "doc/install.rst");
    assert.ok(buildGuide(rankIssues([report], null, {}, now)[0]!, leads, files, "pytest").every((g) => !/failing test/.test(g.title + g.detail)));
  });

  it("doesn't offer a question as something to fix", () => {
    assert.equal(rankIssues([make("[Question] How do I bind a key?")], null, {}, now)[0]!.pickable, false);
  });

  it("doesn't match the tag, or GitHub's own templates, to a file", () => {
    assert.deepEqual(locateFiles(make("[Feature] Faster startup"), [".github/ISSUE_TEMPLATE/feature_request.md", "src/feature_flags.py"]), []);
  });
});

describe("what a name in a traceback is worth", () => {
  const code = { definedIn: (n: string) => (({ basename: ["src/path.py"], file: ["src/path.py"], parse_headers: ["src/headers.py"] }) as Record<string, string[]>)[n] ?? [] };
  it("skips ordinary words, and keeps names and words set as code", () => {
    assert.deepEqual(leadsFromCode({ title: "Fails at random", body: "os.path.basename(x) and file(y)" }, [], code), []);
    assert.equal(leadsFromCode({ title: "Fails", body: "parse_headers(x)" }, [], code)[0]!.path, "src/headers.py");
    assert.equal(leadsFromCode({ title: "Fails", body: "calling `basename` twice" }, [], code)[0]!.path, "src/path.py");
  });
  it("gives the line of a stack frame, and never cuts a path in half", () => {
    const why = locateFiles({ title: "x", body: 'File "/home/someone/.local/lib/python3.11/site-packages/kivy/uix/behaviors/focus.py", line 481, in f' }, ["kivy/uix/behaviors/focus.py"])[0]!.why;
    assert.equal(why, "it's in the stack trace, line 481");
  });
});

describe("what to run, and what was only printed", () => {
  // ray-project/ray#64854, shortened.
  const RAY = "### What happened\n\nread_delta gives the wrong schema.\n\n## Observed Schema (excerpt)\n\n```\nis_2_way    bool   <- last logical name\ncol-4d01    double <- should be a logical name\n```\n\n## Further diagnostics\n\nWe supplied a schema on read:\n\n```python\nds = ds.rename_columns(col_map)\n```\n\n### Reproduction script\n\nNontrivial to reproduce in isolation, it needs a table with column mapping turned on.\n";
  it("takes a block under 'Observed' as output", () => {
    const r = extractRepro(RAY);
    assert.deepEqual(r.codeBlocks, ["ds = ds.rename_columns(col_map)"]);
    assert.equal(r.outputs.length, 1);
  });
  it("quotes what the reporter wrote where the steps go, rather than a workaround from further up", () => {
    const s = rankIssues([issue({ title: "read_delta gives the wrong schema", body: RAY, labels: ["bug"] })], null, {}, NOW)[0]!;
    const step = buildGuide(s, [], [], null).find((g) => g.title === "Reproduce it by hand")!;
    assert.match(step.detail, /in their own words: “Nontrivial to reproduce in isolation/);
  });
  it("sends you to the reporter's own example when that's all they gave", () => {
    const s = rankIssues([issue({ body: "### Reproduction\n\nhttps://github.com/jalik/vite-proxy-bug\n\n### Logs\n\n_No response_", labels: ["bug"] })], null, {}, NOW)[0]!;
    const step = buildGuide(s, [], [], null).find((g) => g.title === "Reproduce it by hand")!;
    assert.match(step.detail, /^The reporter made an example that shows it: https:\/\/github\.com\/jalik\/vite-proxy-bug\nOpen it/);
  });
  it("doesn't take a manifest's list items for steps, and says which error to look for", () => {
    // kubernetes-client/python#2380, shortened.
    const body = "**How to reproduce it**:\n```yaml\nversions:\n- name: v1alpha1\n  served: true\n```\n```python\napi.get_namespaced_custom_object('g', 'v1', 'default', 'podr', 'hello')\n```\n\nTraceback (most recent call last):\n  File \"x.py\", line 1\nkubernetes.client.exceptions.ApiException: (404)\n";
    const r = extractRepro(body);
    assert.deepEqual(r.steps, []);
    const s = rankIssues([issue({ body, labels: ["bug"] })], null, {}, NOW)[0]!;
    const step = buildGuide(s, [], [], null).find((g) => g.title === "Reproduce it by hand")!;
    assert.match(step.detail, /You should see: kubernetes\.client\.exceptions\.ApiException: \(404\)/);
  });
  it("cuts a long snippet between lines", () => {
    const s = rankIssues([issue({ body: "### Reproduction\n```python\n" + "value = compute(1)\n".repeat(80) + "```", labels: ["bug"] })], null, {}, NOW)[0]!;
    const step = buildGuide(s, [], [], null).find((g) => g.title === "Reproduce it by hand")!;
    assert.match(step.detail, /value = compute\(1\)\n…the rest is in the issue\n```/);
  });
});

describe("what to run is never the reporter's own machine", () => {
  const F = "```";
  it("keeps a fixture that is all version fields when it's under the steps", () => {
    const json = '{"api_version":"1","schema_version":"2","format_version":"3"}';
    const r = extractRepro(`### Steps to reproduce\n${F}json\n${json}\n${F}\n`);
    assert.deepEqual(r.codeBlocks, [json]);
    assert.ok(!r.missing.some((m) => m.startsWith("steps")));
    assert.deepEqual(extractRepro(`### Details\n${F}json\n${json}\n${F}\n`).codeBlocks, []);
  });
  it("drops what a script printed before it failed, so what's left can be run", () => {
    const run = (code: string, printed: string) => extractRepro(`${F}python\n${code}\n${printed}\nTraceback (most recent call last):\n  File "a.py", line 3, in <module>\nValueError: no\n${F}`).codeBlocks;
    const code = 'import requests\nprint("starting request")\nrequests.get("http://a")';
    assert.deepEqual(run(code, "starting request"), [code]);
    assert.deepEqual(run(code, "Epoch 1 (loss 0.3)\n   a  b\n0  1  2\n\n[1. 2. 3.]\n2027-01-02\npre-processing\n100%\nDone."), [code]);
    for (const whole of ["import a\nx, y = a.go()", "import a\ndef go():\n    return a", "import a\na.go(\n    1,\n    b=2,\n)", "import a\nfor i in a:\n    print(i)", 'import a\na.sql("""\nselect one\nfrom two""")', "import a\na.x += 1", "import a\nassert a.ok is not None", "import a\n(a.x * a.y).sum()", "import a\na.missing", "import a\na.x / a.y", "import a\n1/0", "import a\na.x[0] + a.y  # fails"])
      assert.deepEqual(run(whole, ""), [whole]);
  });
  it("leaves out system information, by its heading or by what's in it", () => {
    assert.deepEqual(extractRepro(`### Environment\n${F}\nSystem:\n  OS: macOS 14\n${F}`).codeBlocks, []);
    assert.deepEqual(extractRepro(`It breaks.\n\n${F}json\n{"idna": {"version": "2"}, "urllib3": {"version": "1"}, "requests": {"version": "2"}}\n${F}`).codeBlocks, []);
  });
  it("keeps a block under Steps to reproduce, whatever it prints about", () => {
    assert.deepEqual(extractRepro(`## Steps to reproduce\n\n${F}\nnpm ls react\n${F}`).codeBlocks, ["npm ls react"]);
  });
  it("runs what was typed, and not what came back", () => {
    assert.deepEqual(extractRepro(`${F}\n>>> import x\n>>> x.go()\nTraceback (most recent call last):\n  File "a.py", line 1, in go\nValueError: no\n${F}`).codeBlocks, ["import x\nx.go()"]);
    assert.deepEqual(extractRepro(`${F}python\nimport requests\nrequests.get("http://a")\nTraceback (most recent call last):\n  File "a.py", line 1, in go\nValueError: no\n${F}`).codeBlocks, ['import requests\nrequests.get("http://a")']);
  });
});
