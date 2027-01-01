import assert from "node:assert/strict";
import test from "node:test";
import { noteFor, projectFrom, readQueue, wordsIn } from "./queue";

const now = Date.parse("2026-12-31T00:00:00Z"), day = (n: number) => new Date(now - n * 864e5).toISOString();
const pr = (number: number, by: string, body = "", more: object = {}) => ({ number, title: `Change ${number}`, html_url: `https://github.com/a/b/pull/${number}`, body, user: { login: by }, created_at: day(100 - number), updated_at: day(3), comments: 0, ...more });
const word = (n: number, by: string, days: number, inside = false, body = "a word") => ({ issue_url: `https://api.github.com/repos/a/b/issues/${n}`, user: { login: by }, body, created_at: day(days), author_association: inside ? "MEMBER" : "NONE" });

const OPEN = [
  pr(1, "ana", "", { comments: 1 }), pr(2, "ben", "Fixes #50"), pr(3, "cy", "Fixes #50"), pr(4, "dee", "Closes #60"), pr(5, "eli", "", { comments: 2 }), pr(6, "fay"),
  pr(7, "gus", "", { draft: true }), pr(8, "hal", "", { comments: 1 }), pr(9, "ivy"), pr(10, "dependabot[bot]"), pr(11, "jo", "Fixes #70"), pr(12, "jo", "Fixes #70"), pr(13, "kit", "", { comments: 4 }),
];
const calls: string[] = [];
function github(path: string): unknown {
  calls.push(path);
  const u = new URL(path, "https://x"), q = u.searchParams.get("q") ?? "", some = (...n: number[]) => ({ total_count: n.length, items: OPEN.filter((p) => n.includes(p.number)) });
  if (u.pathname === "/search/issues") return q.includes("approved") ? some(1, 9) : q.includes("changes_requested") ? some(8) : q.includes("failure") ? some(9) : q.includes("linked:pr") ? { total_count: 2, items: [{ number: 50 }, { number: 70 }] } : { total_count: OPEN.length, items: OPEN };
  if (u.pathname === "/repos/a/b/issues/60") return { state: "closed", state_reason: "completed", closed_at: day(20) };
  if (u.pathname.endsWith("/issues/comments") && u.searchParams.get("page") === "1") return [word(5, "eli", 2), word(5, "boss", 6, true), word(8, "boss", 4, true), word(6, "ci-bot", 1)];
  return [];
}
const ask = <T>(path: string) => Promise.resolve(github(path) as T);

test("each pull request lands in one pile, with the reason", async () => {
  const q = await readQueue("a/b", ask, undefined, now), pile = Object.fromEntries(q.rows.map((r) => [r.number, r.pile]));
  assert.deepEqual(pile, { 1: "merge", 2: "same", 3: "same", 4: "done", 5: "answered", 6: "unread", 7: "theirs", 8: "theirs", 9: "theirs", 11: "unread", 12: "unread", 13: "quiet" });
  assert.equal(q.bots, 1);
  assert.deepEqual(q.same, [{ issue: 50, numbers: [2, 3] }]);
  assert.equal(q.rows.find((r) => r.number === 4)!.why, "#60 is closed, 20 days ago.");
  assert.equal(q.rows.find((r) => r.number === 9)!.why, "Approved, but a check fails.");
});
test("it stays inside what GitHub allows without an account", async () => {
  calls.length = 0; await readQueue("a/b", ask, undefined, now);
  assert.ok(calls.filter((c) => c.startsWith("/search")).length <= 10);
  assert.ok(calls.filter((c) => !c.startsWith("/search")).length <= 25);
});
test("a list that was cut short doesn't turn into a claim", async () => {
  const cut = <T>(path: string) => Promise.resolve((path.includes("approved") ? { total_count: 900, items: [pr(1, "ana", "", { updated_at: day(1) })] } : github(path)) as T);
  const q = await readQueue("a/b", cut, undefined, now);
  assert.equal(q.rows.find((r) => r.number === 6)!.pile, "quiet", "it could be approved, so nobody can say it went unread");
});
test("an order to a bot isn't an answer, and neither is a bot", () => {
  const w = wordsIn([word(1, "eli", 1, false, "/retest"), word(1, "codecov[bot]", 1), word(1, "boss", 2, true)]);
  assert.deepEqual(w.get(1)!.map((x) => x.by), ["boss"]);
});
test("the note names what the reader can check", async () => {
  const q = await readQueue("a/b", ask, undefined, now);
  assert.match(noteFor(q.rows.find((r) => r.number === 2)!, q)!, /#50\. #2 and #3 all fix it/);
  assert.match(noteFor(q.rows.find((r) => r.number === 4)!, q)!, /#60 is closed now/);
  assert.equal(noteFor(q.rows.find((r) => r.number === 1)!, q), null);
});
test("a project is a project, and a pull request or a person isn't", () => {
  for (const t of ["sveltejs/svelte", "https://github.com/sveltejs/svelte", "github.com/sveltejs/svelte/pulls", "https://github.com/sveltejs/svelte.git"]) assert.equal(projectFrom(t), "sveltejs/svelte");
  for (const t of ["octocat", "a/b#12", "https://github.com/a/b/pull/12", "https://github.com/a/b/compare/x"]) assert.equal(projectFrom(t), null);
});
