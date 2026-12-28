import assert from "node:assert/strict";
import test from "node:test";
import { barredByForm } from "../contributing-facts";
import { criticalBecause, issueMap } from "./issue-map";
import { asksToTry, buildGuide, issueFeatures, issuesNamedBy, notOneTask, rankIssues } from "./issue-scout";

const why = (title: string, ...labels: string[]) => criticalBecause({ title, labels })?.because ?? null;

// Titles and labels as people wrote them, from thirteen projects, December 2026.
test("finds the issues that hurt people, and quotes what says so", () => {
  assert.match(why("[Data] `SaveMode.OVERWRITE` silently drops rows when a checkpoint exists")!, /“silently drops”: it can lose or damage data/);
  assert.match(why("[Core] ray.init() hangs forever under gVisor when many workers start at once")!, /“hangs”/);
  assert.match(why("[Bug] [CLI] kyverno test panics (nil pointer dereference) when JSON-mode is on")!, /“panics”/);
  assert.match(why("[Data] Lists of dates and big-endian arrays get wrong values in tensor columns")!, /“wrong values”: it gives a wrong answer/);
  assert.match(why("GPU Memory leak when deleting DocumentConverter instance (~170MB retained)")!, /“Memory leak”/);
  assert.match(why("kyverno: Nested globalValues.request.operation is silently ignored")!, /goes wrong without telling anyone/);
  assert.match(why("SoundSDL2 freezes when loading audio", "Priority: High")!, /^Labelled Priority: High, and the title says “freezes”/);
  assert.match(why("monkeypatch.setattr undo deletes a child attribute (regression from #14969)")!, /worked before/);
  assert.match(why("unrecognized arguments when using \"-p\" option", "type: regression")!, /^Labelled type: regression/);
});

test("losing data comes before a routine P1, and the maintainers' top label before both", () => {
  const scored = (number: number, title: string, ...labels: string[]) => rankIssues([{ number, title, labels, body: "", url: "", comments: 0, createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-20T00:00:00Z", assignees: [], author: "a" }], null, {})[0]!;
  const all = issueMap([scored(1, "RLlib should not report usage on import", "P1"), scored(2, "OVERWRITE silently drops rows"), scored(3, "Uploads are slow", "P0"), scored(4, "Typo on the home page")]);
  assert.deepEqual(all.map((i) => i.number), [3, 2, 1, 4]);
  assert.deepEqual(all.map((i) => i.critical?.short), ["labelled P0", "can lose or damage data", "labelled P1", undefined]);
});

test("reads a project's own priority labels, and not the ones that only sound like it", () => {
  for (const l of ["priority: high", "Priority: Critical", "P0", "P1", "priority/critical", "severity:high", "release-blocker", "p3-downstream-blocker", "p5-urgent", "security"]) assert.ok(why("Something is off", l), l);
  for (const l of ["triage:critical-review", "clarity: high", "p1-chore", "p2-edge-case", "priority:medium", "priority: low", "priority/backlog", "data", "blocked", "area: security docs", "high contrast"]) assert.equal(why("Something is off", l), null, l);
});

test("talk about a crash isn't a crash", () => {
  for (const t of [
    "Fuzz the Markdown processor for crashes, slow inputs, and frontend/backend differences", "Add a crash reporter", "Evaluate SSRF risk of InferenceGraph serviceUrl in router",
    "HTTP storageUri SSRF fix blocks in-cluster and private model hosts", "Regression tests for the parser", "Linear regression model gives a warning", "The `crash` command needs a flag", "Improve the crash message",
  ]) assert.equal(why(t), null, t);
  assert.equal(why("[Feature] Recover when a worker crashes", "priority: high"), null);
});

test("a pull request that only names an issue is told apart from one that fixes it", () => {
  const pr = { title: "fix: retry", body: "Fixes #4. Found while testing #7, see https://github.com/o/r/issues/9 and https://github.com/other/r/issues/10.\n```\n#11\n```" };
  assert.deepEqual(issuesNamedBy(pr, "O/R"), [7, 9]);
});

test("a form that says outside pull requests are closed is believed, once it's ticked", () => {
  const line = "I understand that the MLflow team implements the fix for this issue and that community PRs for it are closed automatically.";
  assert.match(barredByForm(`### PR policy\n- [x] ${line}`)!, /community PRs for it are closed/);
  assert.equal(barredByForm(`- [ ] ${line}`), undefined);
  assert.equal(barredByForm("Community PRs are welcome. This was closed before."), undefined);
});

test("someone saying it's already fixed on main counts", () => {
  const says = (c: string) => issueFeatures({ number: 1, title: "x", body: "", url: "", labels: [], comments: 1, createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-20T00:00:00Z", assignees: [], author: "a", commentBodies: [c] }, new Date("2026-12-27T00:00:00Z")).likelyHasFix;
  assert.equal(says("This looks already fixed on master by #8067 (merged 2026-12-23), which closed #8031 for the same bug."), true);
  assert.equal(says("Sadly it is not fixed by #8067."), false);
});

// wuisabel-gif/MemWhale: 38 open issues, and most ask for a person with the right machine.
test("a task to try something isn't sold as a fix", () => {
  const task = { number: 602, title: "test(sync): try mw push and mw pull between two real computers", body: "## Goal\n\nTry both directions between two real machines and report. No code needed.\n\n## Steps\n\n1. Install it on both.\n2. Run `mw push`.\n", url: "", labels: ["documentation", "good first issue"], comments: 0, createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-20T00:00:00Z", assignees: [], author: "a" };
  const s = rankIssues([task], null, {}, new Date("2026-12-27T00:00:00Z"), true)[0]!;
  assert.equal(s.features.kind, "try");
  assert.ok(s.reasons.some((r) => /not to change code/.test(r.text)));
  const guide = buildGuide(s, [], [], "cargo test");
  assert.match(guide[0]!.detail, /“try mw push and mw pull between two real computers”/);
  assert.match(guide[1]!.detail, /^1\. Install it on both\./);
  assert.ok(!guide.some((g) => /failing test/.test(g.title)));
});

test("real bugs about live or real things are still bugs", () => {
  for (const title of ["Test hangs when using mp.Pool", "fix: live reload runs twice", "Check fails for real numbers below zero", "Verify command prints nothing"]) assert.equal(asksToTry({ title, body: "Steps: run it." }), false, title);
});

test("an index is an index with a commit-style prefix too", () => {
  assert.match(notOneTask({ title: "docs(contributing): start here with good first contributions", labels: [], author: "a" })!, /collects smaller issues/);
});
