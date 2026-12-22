import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildGuide, extractRepro, isTestPath, issueFeatures, locateFiles, rankIssues, suggestTestFile, type ScoutIssue } from "./issue-scout.ts";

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
