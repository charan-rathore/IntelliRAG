/**
 * What broke when we used the issue finder for a real contribution on 26 December 2026:
 * six projects under 1,000 stars, from picking an issue to asking for it.
 * The wording is what those projects and reporters wrote.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { askFirstFor, claimingOf, testCommandIn } from "../contributing-facts";
import { buildGuide, extractRepro, locateFiles, notOneTask, rankIssues, reporterHasIt, type ScoutIssue } from "./issue-scout";

const now = new Date("2026-12-26T12:00:00Z");
const issue = (over: Partial<ScoutIssue>): ScoutIssue => ({ number: 1, title: "Crash on empty input", body: "", url: "", labels: ["bug"], comments: 0, createdAt: "2026-12-20T00:00:00Z", updatedAt: "2026-12-24T00:00:00Z", assignees: [], author: "someone", ...over });
const guide = (text: string) => [{ path: "CONTRIBUTING.md", text }];

const RAILTRACKS = guide(`# Contributing

### Finding something to work on

**Don't PR against issues without the \`help wanted\` label** unless you've commented first and a maintainer has said "go ahead." Untagged issues are either not yet triaged or already owned by a maintainer.

If an issue does not have the \`help wanted\` label and is not assigned to anyone, you are free to leave a comment requesting assignment. Include a plan, and wait for a maintainer to approve before opening a PR.

### Testing

\`\`\`bash
pytest
\`\`\`
`);

describe("a reporter who already has the fix", () => {
  for (const said of [
    "I have a tested fix for option 1, with a regression test in `tests/test_bench_report.py`, and can open the PR.",
    "Could you assign this issue to me?",
    "I have a fix with tests ready: https://github.com/StaysUp/agentbus/compare/main...x. I already have two pull requests open.",
    "I'm taking this one and will open the PR with the fix.",
    "I'm fixing this in two PRs.",
    "I\u2019m working on this one, on top of #998.",
    "I have a small fix with a test.",
  ]) it(said.slice(0, 48), () => {
    const [top] = rankIssues([issue({ body: `It crashes.\n\n${said}` })], null, {}, now);
    assert.equal(top!.pickable, false);
    assert.match(top!.reasons.map((r) => r.text).join(" "), /already on it/);
  });
  for (const said of [
    'Comment "I\'d like to take this" and a maintainer replies and assigns it to you.',
    "- [ ] I'm working on this myself",
    "I have a branch that shows the bug.",
    "I have the fix for the other bug in mind, but this one is different.",
    "Happy to test a fix.",
    "> I'm working on this",
  ]) it(`leaves alone: ${said.slice(0, 40)}`, () => assert.equal(reporterHasIt(said), null));
});

it("a reporter who went quiet doesn't hold it for ever", () => {
  const [s] = rankIssues([issue({ body: "I'm working on this.", updatedAt: "2026-09-01T00:00:00Z" })], null, {}, now);
  assert.equal(s!.pickable, true);
  assert.match(s!.reasons.map((r) => r.text).join(" "), /quiet for 117 days/);
});

describe("how a project wants it done", () => {
  it("asks for a yes when the label is missing, and not when it's there", () => {
    const c = claimingOf(RAILTRACKS), all = ["help wanted", "area:core"];
    assert.equal(c.label, "help wanted");
    assert.match(askFirstFor(c, ["area:core"], all)!, /help wanted label.*maintainer's yes/);
    assert.equal(askFirstFor(c, ["Help-Wanted"], all), undefined);
    // A project that never uses the label can't be asking for it.
    assert.equal(askFirstFor(c, [], ["area:core"]), undefined);
  });
  it("puts the asking first in the plan, and the issue that needs none above the one that does", () => {
    const ranked = rankIssues([issue({ number: 1, askFirst: "It doesn't have the help wanted label." }), issue({ number: 2 })], null, {}, now);
    assert.deepEqual(ranked.map((r) => r.issue.number), [2, 1]);
    assert.equal(buildGuide(ranked[1]!, [], [], "pytest")[0]!.title, "Ask for it first");
    assert.notEqual(buildGuide(ranked[0]!, [], [], "pytest")[0]!.title, "Ask for it first");
  });
  it("finds being assigned, reviewing first, open limits and signed commits", () => {
    assert.match(claimingOf(guide("Comment on the issue to take it, and a maintainer assigns it to you.")).rules[0]!.text, /assigns it to you/);
    const bus = claimingOf(guide("- **Keep to 2 open pull requests at a time,** so reviews keep up.\n- **One approving review from another contributor first.** Read someone else's pull request."));
    assert.equal(bus.rules.length, 2);
    assert.equal(claimingOf(guide("All commits must be GPG signed before we can merge.")).rules.length, 1);
  });
  it("knows when nobody has to ask", () => {
    const c = claimingOf(guide("**You do not need permission to start.** Do not wait for a maintainer to reply or assign you."));
    assert.equal(c.free, true);
    assert.equal(c.rules.length, 0);
  });
  it("says nothing about a guide that has no such rule", () => {
    const c = claimingOf(guide("Fork the repo, make your change and open a pull request. We'll review it soon."));
    assert.deepEqual([c.rules.length, c.free, c.label], [0, false, null]);
  });
});

describe("the project's own test command", () => {
  it("beats the guess", () => {
    assert.equal(testCommandIn(guide("```bash\nmake test\n```"), "go test ./..."), "make test");
    assert.equal(testCommandIn(guide("Run `uv run pytest` before you push."), "pytest"), "uv run pytest");
  });
  it("picks the one for the main language when the guide has two", () => {
    assert.equal(testCommandIn(guide("```\nnpm test\n```\n\n```\ncargo test -p core -p cli\n```"), "cargo test"), "cargo test -p core -p cli");
  });
  it("isn't a link that reStructuredText wrote in backticks, or the command that builds the docs", () => {
    const rst = { path: "CONTRIBUTING.rst", text: "Setup\n=====\n\nBuild the docs::\n\n    $ tox -e docs\n\nWe have a config for running tests using `tox <https://tox.readthedocs.io>`_.\n\nTests\n=====\n\nTests are run using ``tox``::\n\n    tox -e linting,py313\n" };
    assert.equal(testCommandIn([rst], "pytest"), "tox");
  });
  it("isn't the command that builds the docs, even when that comes first", () => {
    assert.equal(testCommandIn(guide("Build the docs with `tox -e docs`. Run the tests with `tox`."), "pytest"), "tox");
  });
  it("is nothing when the guide gives none", () => assert.equal(testCommandIn(guide("Tests are welcome."), "pytest"), null));
});

it("a pinned list of starter tasks isn't one task", () => {
  assert.ok(notOneTask({ title: "Start here: good first contributions", labels: [], author: "x" }));
  assert.equal(notOneTask({ title: "Start here link on the home page is broken", labels: ["bug"], author: "x" }), null);
});

it("the project's own name is no clue to a file", () => {
  const files = ["packaging/apparmor/agentbus", "packaging/agentbus.go", "internal/usage/listen.go"];
  assert.deepEqual(locateFiles({ title: "agentbus usage: open does not listen", body: "" }, files, 5, "agentbus").map((l) => l.path), ["internal/usage/listen.go"]);
});

it("tells you to try it on the newest code, because an open issue may be fixed already", () => {
  const [s] = rankIssues([issue({ body: "## Steps to reproduce\n1. Run it with an empty file\n2. See the crash" })], null, {}, now);
  assert.match(buildGuide(s!, [], [], null).map((g) => g.detail).join(" "), /somebody fixed it without closing this/);
});

describe("a report written in a form with one description box (railtracks 1967)", () => {
  const body = `### Description

I expected the choices in a \`Literal\` to reach the model when the parameter is optional.

Output on main (3c7609e):

\`\`\`
optional {'anyOf': [{'type': 'object'}]}
\`\`\`

### Reproduction

\`\`\`python
print(Tool.from_function(search))
\`\`\`

### System info

\`\`\`shell
Python 3.13
\`\`\`
`;
  const r = extractRepro(body);
  it("runs the code under Reproduction, not what was printed", () => {
    assert.equal(r.codeBlocks[0], "print(Tool.from_function(search))");
    assert.match(r.outputs[0]!, /anyOf/);
  });
  it("finds what was expected and what happened", () => {
    assert.match(r.expected!, /^I expected the choices in a `Literal` to reach the model/);
    assert.match(r.actual!, /'type': 'object'/);
    assert.ok(!r.missing.some((m) => /expected|actually happened/.test(m)));
  });
  it("still says so when nothing was expected", () => assert.ok(["It crashes. An expected value is null.", "It took longer than I expected. Both had changed the same files."].every((b) => extractRepro(b).missing.some((m) => /expected/.test(m)))));
});

it("says what holds an issue up before what's good about it", () => {
  const [s] = rankIssues([issue({ body: "I'm working on this." })], null, {}, now);
  assert.equal(s!.reasons[0]!.sign, "-");
  assert.match(s!.reasons[0]!.text, /already on it/);
});
