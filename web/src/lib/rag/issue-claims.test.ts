import assert from "node:assert/strict";
import { test } from "node:test";
import { claimsOn, claimsWork, whoHasIt, type ThreadComment } from "./issue-claims";
import { issueFeatures, rankIssues, type ScoutIssue } from "./issue-scout";

const NOW = new Date("2026-12-26T07:00:00Z");
const on = (day: string) => `${day}T10:00:00Z`;
const verdict = (thread: ThreadComment[]) => whoHasIt(claimsOn(thread, NOW));

// How people ask for an issue, from Jaeger, Meshery, Layer5, Argo CD, Kyverno, Kustomize and Kubeflow threads.
const ASKS = [
  "Hi, I’d like to work on this issue. I’ll investigate the goroutine leak.",
  "assign this issue to me",
  "I want to work on this issue could you assign this to me Thanks",
  "Hey can you please assign me this issue?",
  "hi , i would love to take up this issue, can i be assigned this? thanks!",
  "If possible, could i be please assigned this issue .",
  "Hi, can I take up this issue?",
  "I'm interested in picking this up. Happy to discuss approach if needed.",
  "Interested in working on this. From what I can see, the v3 API is grpc-gateway based.",
  "I'd like to contribute to this issue! I'll create a beginner-friendly template.",
  "Hi, I’ve picked up this issue and will open a pull request.",
  "I'd like to give this a try",
  "/assign",
  "take",
  "@rustbot claim",
  // pandas, scikit-learn, vite, LangChain, Grafana and promptfoo, January 2027. None says "work on".
  "I'll open a PR shortly.",
  "I can prepare a fix + tests if maintainers confirm.",
  "I'd like to investigate this. Plan: look into the NoData alert behaviour.",
  "Happy to open the PR once assigned.",
  "Could I be assigned to this issue so I can open a PR?",
  "If this is a direction the maintainers would be interested in, I'd be willing to investigate the dependency structure, prototype a solution, and run tests.",
  "I'd like to fix this",
];
const NOT_ASKS = [
  "Happy to take a look at the logs if you send them.",
  "I'd like to take a step back here: what is this for?",
  "Following up on the question about adding Badger: I looked at what it would take.",
  "I tried to reproduce this on main and could not.",
  "Are you still working on this?",
  "> I'd like to work on this\n\nPlease go ahead.",
  "/remove-lifecycle stale",
  "I won't be able to take up M3 after all, so I'm freeing it up for someone else.",
  "Is this fixed? It takes a while to start.",
  "I'd be happy to investigate if you share the logs.",
  "Would you be willing to submit a PR?",
  "Can you open a PR for this?",
  "I'll open a separate issue for that.",
];
for (const text of ASKS) test(`asks for it: ${text.slice(0, 60)}`, () => assert.equal(claimsWork(text), true));
for (const text of NOT_ASKS) test(`doesn't: ${text.slice(0, 60)}`, () => assert.equal(claimsWork(text), false));

test("an ask from years ago is mentioned but doesn't hold the issue", () => {
  const v = verdict([{ body: "I would like to work on this issue", author: "MeenuyD", at: on("2023-09-10") }]);
  assert.equal(v?.held, false);
  assert.match(v!.say, /MeenuyD asked to take this and last wrote here 3 years ago\. Ask in the thread/);
});

test("someone who asked long ago and still writes there has it", () => {
  const v = verdict([
    { body: "I'd like to work on this", author: "ana", at: on("2026-09-01") },
    { body: "Rebased, waiting on review.", author: "ana", at: on("2026-12-20") },
  ]);
  assert.equal(v?.held, true);
  assert.match(v!.say, /ana .* 5 days ago/);
});

test("giving it up, or a maintainer opening it up, frees it", () => {
  const ask = { body: "/assign", author: "ana", at: on("2026-12-20") };
  assert.equal(verdict([ask, { body: "/unassign", author: "ana", at: on("2026-12-22") }]), null);
  assert.equal(verdict([ask, { body: "No recent activity, unassigning to open it up for new contributors.", author: "m", maintainer: true, at: on("2026-12-24") }]), null);
  // The same words from someone who can't decide that change nothing.
  assert.equal(verdict([ask, { body: "Maybe unassign ana?", author: "bob", at: on("2026-12-24") }])?.held, true);
});

test("the person a maintainer names comes before the last one to ask", () => {
  const v = verdict([
    { body: "Thanks, but @danvau7 is already working on that here: #4308", author: "andrey", maintainer: true, at: on("2026-12-03") },
    { body: "can i work on the issue", author: "aqua", at: on("2026-12-19") },
  ]);
  assert.equal(v?.say, "The project gave this to danvau7 22 days ago.");
});

test("a bot's reminder isn't a claim", () => assert.equal(verdict([{ body: "To take this, comment and I will assign it to me.", author: "github-actions[bot]", at: on("2026-12-20") }]), null));

const issue = (over: Partial<ScoutIssue>): ScoutIssue => ({ number: 1, title: "Crash on start", body: "It crashes.", url: "u", labels: ["bug"], comments: 1, createdAt: on("2026-01-01"), updatedAt: on("2026-12-20"), assignees: [], author: "rep", ...over });

test("a stale ask leaves an issue open to a newcomer, with the warning", () => {
  const [s] = rankIssues([issue({ commentBodies: ["I'd like to work on this"], commentAuthors: ["old"], commentDates: [on("2024-01-05")] })], null, {}, NOW);
  assert.equal(s!.pickable, true);
  assert.ok(s!.reasons.some((r) => r.sign === "-" && /old asked to take this/.test(r.text)));
});

test("the reporter offering a fix in the thread counts like offering it in the report", () => {
  const f = issueFeatures(issue({ commentBodies: ["if its valid then I can submit a PR!"], commentAuthors: ["rep"], commentDates: [on("2026-12-22")] }), NOW);
  assert.equal(f.reporterOffers, true);
});

test("one that five people asked for comes after one that nobody has", () => {
  const five = ["a", "b", "c", "d", "e"];
  const tried = issue({ number: 1, labels: ["bug", "good first issue"], comments: 5, commentBodies: five.map(() => "I'd like to work on this"), commentAuthors: five, commentDates: five.map(() => on("2026-06-01")) });
  assert.deepEqual(rankIssues([tried, issue({ number: 2 })], null, {}, NOW).map((s) => s.issue.number), [2, 1]);
});
test("a complaint about how a security report was handled isn't suggested before a bug", () => {
  const ranked = rankIssues([issue({ number: 1, title: "No response to security vulnerability report submitted to GitHub Security" }), issue({ number: 2, title: "Crash when a security group has no rules" })], null, {}, NOW);
  assert.deepEqual(ranked.map((s) => s.issue.number), [2, 1]);
  assert.ok(ranked[1]!.reasons.some((r) => /security report is handled/.test(r.text)));
  assert.ok(!ranked[0]!.reasons.some((r) => /security report/.test(r.text)));
});

test("a merged pull request that did part of it is a good sign, one that only mentions it isn't", async () => {
  const { landedOn } = await import("./issue-scout");
  const pr = (number: number, body: string, merged = true) => ({ number, title: "x", body, html_url: `https://github.com/o/r/pull/${number}`, pull_request: { merged_at: merged ? on("2026-12-20") : null }, user: { login: "ana" } });
  const landed = landedOn([pr(9, "Relates to #5. I moved one package out."), pr(8, "Similar to #6."), pr(7, "Part of #5", false), pr(10, "Related to https://github.com/other/repo/issues/5")], "o/r");
  assert.deepEqual([...landed].map(([n, a]) => [n, a.map((x) => x.number)]), [[5, [9]]]);
  const [s] = rankIssues([{ number: 5, title: "Package is 500 MB", body: "Install it and look", url: "", labels: [], comments: 0, reactions: 0, createdAt: on("2026-12-01"), updatedAt: on("2026-12-20"), assignees: [], author: "z", landed: landed.get(5) } as ScoutIssue], null, {});
  assert.ok(s!.reasons.some((r) => r.sign === "+" && /#9 by ana did part of this and was merged/.test(r.text)));
});

test("somebody who ran it and says it's gone is worth hearing, maintainer or not", async () => {
  const { saidGone } = await import("./issue-scout");
  const gone = (...commentBodies: string[]) => saidGone({ commentBodies });
  // fsspec #775: called free on 1 January 2027, a week after this comment.
  // Word for word, links and all: people write a commit as a link.
  const real = "I reproduced `KeyError: 'commit'` with the GitHub backend from 3cc5b48 against `apache/arrow-go@602282f`, which has two submodules at the root. Since [8722684](https://github.com/fsspec/filesystem_spec/commit/8722684df1a026d672672da6b4cb5df0f2307715) the listing filters out gitlinks, and on fb4acc3 I verified that both `ls(\"\")` and `ls(\"\", detail=True)` return all 23 ordinary entries while skipping `arrow-testing` and `parquet-testing`.\n";
  assert.match(gone(real)!, /^Since 8722684/); for (const t of ["This no longer happens on main for me.", "This is a duplicate of #2479, and it no longer happens in Recharts 3.", "I cannot reproduce this on the latest release"]) assert.ok(gone(t), t);
  for (const t of ["It broke since 3cc5b48 and returns nothing", "Does this no longer happen on main?", "After abc1234 it still fails", "It no longer happens in 3 of the cases", "It may already be fixed in 2.15, but I haven't tested that version", "It would be great if this no longer happened on main"]) assert.equal(gone(t), null, t);
  assert.equal(gone(real, "I can reproduce this on the latest version."), null);
  const [s] = rankIssues([{ number: 775, title: "ls raises for submodules", body: "KeyError", url: "", labels: [], comments: 1, reactions: 0, createdAt: on("2021-10-01"), updatedAt: on("2026-12-20"), assignees: [], author: "z", commentBodies: [real], commentAuthors: ["archit"], commentDates: [on("2026-12-20")] } as ScoutIssue], null, {});
  assert.ok(s!.reasons.some((r) => r.sign === "-" && /says it's gone/.test(r.text)));
});
test("an offer to fix all of it counts as the reporter offering", () => {
  const [s] = rankIssues([{ number: 1, title: "Examples fail", body: "I'd like to fix all of the above in one PR, but I can split it.", url: "", labels: [], comments: 0, reactions: 0, createdAt: on("2026-12-20"), updatedAt: on("2026-12-20"), assignees: [], author: "z" } as ScoutIssue], null, {});
  assert.ok(s!.reasons.some((r) => /ask in the thread/i.test(r.text)));
});
