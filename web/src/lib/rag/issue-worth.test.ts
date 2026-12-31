import assert from "node:assert/strict";
import { test } from "node:test";
import { rankIssues, type ScoutIssue } from "./issue-scout";
import { toScoutIssue } from "./issue-scout-run";
import { worthOf } from "./issue-worth";

const NOW = new Date("2026-12-31T00:00:00Z");
const issue = (over: Partial<ScoutIssue> = {}): ScoutIssue => ({ number: 1, title: "Something odd", body: "", url: "", labels: [], comments: 0, createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-20T00:00:00Z", assignees: [], author: "ana", ...over });

test("says why it matters, the strongest first, with something to check in each", () => {
  const w = worthOf(issue({ title: "Export silently drops rows", milestone: "3.2", reactions: 14, commentBodies: ["me too", "same", "PR welcome"], commentAuthors: ["bo", "cy", "mia"], commentDates: ["", "", "2026-12-29T00:00:00Z"], byMaintainer: [false, false, true] }), "bug", NOW);
  assert.match(w.matters[0]!, /silently drops/);
  assert.deepEqual(w.matters.slice(1), ["Maintainers planned it for 3.2, so somebody is waiting for it.", "14 people reacted to it.", "2 people besides the reporter wrote in the thread.", "mia, who can merge here, answered 2 days ago. Read what they want before you start."]);
  assert.equal(w.short, "can lose or damage data");
});

test("says so when nobody else has asked, and doesn't when the thread wasn't read", () => {
  assert.match(worthOf(issue({ commentBodies: [], commentAuthors: [], byMaintainer: [] }), "bug", NOW).matters[0]!, /Nobody but the reporter/);
  assert.equal(worthOf(issue(), "bug", NOW).short, null);
  assert.match(worthOf(issue({ comments: 4 }), "bug", NOW).matters[0]!, /wasn't read/);
});

test("the reporter talking to themselves, and a bot, aren't other people", () => {
  assert.equal(worthOf(issue({ commentBodies: ["", "", ""], commentAuthors: ["ana", "ana", "stale[bot]"], commentDates: [], byMaintainer: [false, false, false] }), "bug", NOW).short, null);
});

test("a milestone called Backlog plans nothing", () => {
  const raw = { number: 1, title: "x", body: null, html_url: "", labels: [], comments: 0, created_at: "", updated_at: "" };
  assert.equal(toScoutIssue({ ...raw, milestone: { title: "Backlog", state: "open" } }).milestone, undefined);
  assert.equal(toScoutIssue({ ...raw, milestone: { title: "v3.2", state: "closed" } }).milestone, undefined);
  assert.equal(toScoutIssue({ ...raw, milestone: { title: "v3.2", state: "open" } }).milestone, "v3.2");
});

test("what somebody likes comes first, and never makes a taken issue free", () => {
  const all = [issue({ number: 1, title: "Crash in the parser", labels: ["bug"] }), issue({ number: 2, title: "Wrong typing for Client.send", labels: ["typing"] }), issue({ number: 3, title: "typing: overloads missing", assignees: ["bo"] })];
  const ranked = rankIssues(all, null, {}, NOW, false, "typing, docs");
  assert.deepEqual(ranked.map((r) => [r.issue.number, r.pickable]), [[2, true], [1, true], [3, false]]);
  assert.equal(rankIssues([issue({ number: 5, title: "Crash", labels: ["bug"] }), issue({ number: 6, title: "Install page is out of date", labels: ["Documentation"] })], null, {}, NOW, false, "docs")[0]!.issue.number, 6, "docs means documentation");
  assert.deepEqual(ranked[0]!.reasons.filter((r) => r.about === "fit").map((r) => r.text), ["You asked for “typing”, and its title or labels say so."]);
});
