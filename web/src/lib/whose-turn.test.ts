import assert from "node:assert/strict";
import { test } from "node:test";
import { inOrder, onMain, openBy, personFrom, piles, saidIn, turnOf, whoseTurn, type Happened, type Mine } from "./whose-turn";

const NOW = Date.parse("2026-12-29T00:00:00Z"), day = (n: number) => new Date(NOW - n * 86_400_000).toISOString();
const pr: Mine = { repo: "kserve/kserve", number: 1, title: "Fix it", url: "", opened: day(40), author: "ana", draft: false };
const word = (login: string, n: number, body: string, author_association = "CONTRIBUTOR"): Happened => ({ event: "commented", user: { login }, author_association, created_at: day(n), body });
const review = (login: string, n: number, state: string, body = "", author_association = "MEMBER"): Happened => ({ event: "reviewed", user: { login }, author_association, submitted_at: day(n), state, body });
const push = (n: number): Happened => ({ event: "committed", committer: { date: day(n) } });
const turn = (events: Happened[], failing: string[] = [], merge = "blocked", p = pr) => whoseTurn(p, events, failing, merge, NOW);

test("a review nobody answered is yours, and a push after it is an answer", () => {
  const asked = review("max", 9, "changes_requested", "Please move the test next to the others.");
  assert.deepEqual([turn([push(12), asked]).who, turn([push(12), asked]).since], ["you", 9]);
  assert.match(turn([push(12), asked]).why, /9 days ago: “Please move the test/);
  assert.deepEqual([turn([asked, push(8)]).who, turn([asked, push(8)]).what], ["them", "Ask max to look again"]);
  assert.equal(turn([asked, push(2)]).what, "Wait for the second look");
});
test("only the last verdict of each reviewer counts", () => {
  assert.equal(turn([review("max", 9, "changes_requested"), push(8), review("max", 3, "approved")]).what, "Wait for the merge");
  assert.equal(turn([review("max", 9, "changes_requested"), review("max", 3, "dismissed")]).who, "them");
  assert.equal(turn([push(8), review("private-member", 3, "changes_requested", "Use bail!", "CONTRIBUTOR")]).what, "Answer private-member's review");
  assert.notEqual(turn([review("passer-by", 3, "approved", "", "NONE")]).what, "Wait for the merge", "a stranger's tick merges nothing");
});
test("a maintainer's comment needs an answer, and a passer-by's only when it asks something", () => {
  assert.equal(turn([push(12), word("max", 5, "This also changes the default.", "MEMBER")]).what, "Answer max");
  assert.equal(turn([push(12), word("bo", 5, "We'd love this too.")]).who, "them");
  assert.equal(turn([push(12), word("bo", 5, "Is anything blocking this?")]).what, "Answer bo");
  assert.equal(turn([push(12), word("max", 5, "Thanks, looks good!", "MEMBER")]).who, "them");
});
test("bots and orders to bots aren't people talking", () => {
  const noise = [{ ...word("greptile-apps[bot]", 1, "Is this right?") }, word("k8s-ci-robot", 1, "Needs ok-to-test?", "MEMBER"), word("max", 1, "/rerun-failed", "MEMBER"), word("max", 1, "/lgtm\n/approve", "MEMBER")];
  assert.equal(saidIn(noise).length, 0);
  assert.equal(turn([push(12), ...noise]).what, "One polite comment is fair");
});
test("ask once, then stop", () => {
  assert.equal(turn([push(3)]).what, "Wait");
  assert.equal(turn([push(12)]).what, "One polite comment is fair");
  assert.equal(turn([push(30), word("ana", 10, "Anything I should change?")]).what, "Leave it, start another");
  assert.equal(turn([push(30), word("ana", 2, "Anything I should change?")]).what, "Wait");
});
test("a conflict, a draft and a failed check are yours", () => {
  assert.equal(turn([push(3)], [], "dirty").what, "Fix the conflict");
  assert.equal(turn([push(3)], [], "clean", { ...pr, draft: true }).what, "Mark it ready");
  assert.match(turn([push(3)], ["lint", "e2e"]).why, /^lint and 1 more failed/);
  assert.equal(turn([push(3), word("max", 1, "Could you add a test?", "MEMBER")], ["lint"]).what, "Answer max", "a person comes before a check");
});
test("a failed check says whether the main branch has it too, and that somebody already approved", () => {
  const main = (conclusion: string) => [{ name: "lint", conclusion }, { name: "docs", conclusion: "success" }];
  assert.deepEqual([onMain(["lint"], main("failure")), onMain(["lint"], main("success")), onMain(["e2e"], main("success")), onMain([], main("success"))], ["fail", "pass", null, null]);
  assert.equal(whoseTurn(pr, [push(3)], ["lint"], "blocked", NOW, "fail").who, "them");
  const stale = whoseTurn(pr, [push(5), review("max", 3, "approved")], ["lint"], "blocked", NOW, "pass");
  assert.deepEqual([stale.who, stale.what], ["you", "Update your branch first"]);
  assert.match(stale.why, /^max approved it, but lint failed/);
});
test("in your own project nobody else has to move", () => {
  assert.equal(turn([push(4)], [], "clean", { ...pr, repo: "Ana/site" }).what, "Merge it or close it");
  assert.match(turn([push(4)], [], "clean", { ...pr, repo: "Ana/site" }).why, /last moved 4 days ago/);
});
test("a push isn't something you wrote", () => {
  assert.match(turn([push(30), word("ana", 10, "Anything I should change?"), push(0)]).why, /You wrote 10 days ago/);
});
test("yours come first, longest wait first", () => {
  const row = (number: number, who: "you" | "them", since: number) => ({ ...pr, number, turn: { who, since, what: "", why: "" } });
  assert.deepEqual(inOrder([row(1, "them", 30), row(2, "you", 1), row(3, "you", 9)]).map((r) => r.number), [3, 2, 1]);
});
test("a pile is three or more in somebody else's project", () => {
  const at = (repo: string, n: number) => Array.from({ length: n }, (_, i) => ({ ...pr, repo, number: i }));
  assert.deepEqual(piles([...at("kserve/kserve", 10), ...at("kivy/kivy", 2), ...at("ana/own", 5)]), [{ repo: "kserve/kserve", count: 10 }]);
});
test("reads a name, however it's pasted", () => {
  for (const t of ["octo-cat", "@octo-cat", "https://github.com/octo-cat", "github.com/octo-cat/", "github.com/octo-cat?tab=repositories"]) assert.equal(personFrom(t), "octo-cat");
  for (const t of ["owner/name#12", "github.com/owner/name/pull/12", "two words", "-x", "a--b", ""]) assert.equal(personFrom(t), null);
});
test("reads every page of a long conversation, because the end decides", async () => {
  const asked: string[] = [], old = Array.from({ length: 100 }, () => word("ana", 30, "note"));
  const ask = async <T,>(p: string) => { asked.push(p); return (p.includes("/timeline") ? (p.includes("page=2") ? [word("max", 2, "Can you rebase?", "MEMBER")] : old) : p.includes("check-runs") ? { check_runs: [] } : p.startsWith("/search") ? { total_count: 1, items: [{ number: 1, title: "t", html_url: "u", created_at: day(40), repository_url: "https://api.github.com/repos/kserve/kserve", user: { login: "ana" } }] } : { mergeable_state: "blocked", head: { sha: "x" } }) as T; };
  const { all } = await openBy("ana", ask);
  assert.equal(all[0]!.repo, "kserve/kserve");
  assert.equal((await turnOf(all[0]!, ask, NOW)).turn.what, "Answer max");
  assert.equal(asked.length, 5);
});
