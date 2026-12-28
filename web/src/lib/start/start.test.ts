import assert from "node:assert/strict";
import test from "node:test";
import { answerStart } from "./answer";
import { fits, named, orgs, skillsIn } from "./fits";
import { GUIDES } from "./guides";
import { sayFor, startAsked, suggest, forNewcomers, afterNothing } from "./start";

const guide = (q: string, repo = false) => { const a = startAsked(q, { repo }); return a?.sure ? a.guide.id : a ? "which" : null; };

test("every question on offer is answered by its own guide", () => {
  for (const g of GUIDES) assert.equal(guide(g.q), g.id, g.q);
  assert.equal(new Set(GUIDES.map((g) => g.id)).size, GUIDES.length);
});
test("questions as people type them", () => {
  for (const [q, id] of [["can bca students apply for gsoc?", "eligible"], ["Does cgpa criteria require for GSOC?", "grades"], ["Hii Bhaiyya .. Can You Make Video On ,How To Make An Good Proposal ?", "proposal"], ["I am in 7th sem can i apply", "eligible"], ["can we submit two proposals in the same organization", "proposals"], ["Can we use AI tools to write the code", "ai"], ["how to know which orgs will repeat their participation in 2027", "org-dropped"], ["my pr was closed without merging", "rejected"], ["nobody is reviewing my pr", "no-reply"], ["how to resolve merge conflicts in my pr", "conflict"]] as const) assert.equal(guide(q), id, q);
});
test("careers, courses and somebody's desk are not ours", () => {
  for (const q of ["Bro Can you please make a video on how to create a professional resume", "Bhaiya aapka monitor kaun sa hai", "how to get github followers?", "", "   "]) assert.equal(guide(q), null, q);
});
test("with a repository open, its own questions stay with it", () => {
  for (const q of ["How do I contribute?", "How do I run the tests?", "Can I pause the queue?", "branch for pull requests: develop?", "How do I set a timeout?", "Does it support Python 3.13?", "How do I apply a migration?"]) assert.equal(guide(q, true), null, q);
  assert.equal(guide("how do i start contributing to open source", true), "start");
  assert.equal(guide("When can I apply for GSoC 2027?", true), "dates");
});
test("suggestions follow the typing and never repeat", () => {
  assert.equal(suggest("").length, 6);
  assert.ok(suggest("propos").some((g) => g.id === "proposal"));
  assert.ok(suggest("is my cgpa").some((g) => g.id === "grades"));
  assert.equal(new Set(suggest("how")).size, suggest("how").length);
  assert.deepEqual(suggest("zzqx"), []);
});
test("the time left is counted from today", () => {
  const g = GUIDES.find((x) => x.id === "time-left")!;
  assert.match(sayFor(g, Date.UTC(2026, 11, 25)), /11 weeks from now/);
  assert.match(sayFor(g, Date.UTC(2027, 2, 12)), /tight/);
  assert.match(sayFor(g, Date.UTC(2027, 3, 2)), /closed on 30 March/);
});
test("projects fit what was said, and nothing is suggested before anything is", () => {
  assert.deepEqual(fits("Which project should I choose?").found, []);
  for (const [q, l] of [["I know PHP", /^PHP$/], ["android with kotlin", /^Kotlin$/]] as const) assert.match(fits(q).found[0]!.org.lang ?? "", l, q);
  assert.ok(fits("MERN").found.every((f) => (f.org.people ?? 0) >= 3));
  assert.deepEqual(skillsIn("I know javascript").map((s) => s.name), ["JavaScript"], "JavaScript isn't Java");
});
test("an organisation somebody names is spotted, and ordinary words aren't", () => {
  assert.deepEqual(named("i've choose drupal association").map((o) => o.name), ["Drupal Association"]);
  assert.deepEqual(named("sir i have selected Data for the Common Good (D4CG)").map((o) => o.name), ["Data for the Common Good"]);
  assert.deepEqual(named("can I use the data in an open project"), []);
  assert.equal(answerStart("should I go with jitsi").kind, "org");
  assert.equal(answerStart("how do I write a proposal for jitsi").kind, "guide");
});
test("nobody is said to be ignored where the merges couldn't be counted", () => {
  for (const org of orgs.filter((o) => o.people === undefined)) { const a = answerStart(`is ${org.name} a good organisation to choose`); if (a.kind === "org") for (const o of a.orgs) if (o.org === org) assert.doesNotMatch(`${o.verdict} ${o.why.join(" ")}`, /Nobody/, org.name); }
});
test("every step leads somewhere", () => {
  for (const g of GUIDES) { assert.ok(g.next.length, g.id); for (const s of g.next) { assert.match(s.to, /^(?:https:\/\/|\/|#)/, s.text); const q = /first-contribution\?q=(.+)$/.exec(s.to)?.[1]; if (q) assert.ok(guide(decodeURIComponent(q.replace(/\+/g, " "))), s.to); } }
});

test("on the home page a newcomer gets the guide, and a project's own questions stay with it", () => {
  for (const q of ["which gsoc org is best for a python beginner", "is kivy a good choice for gsoc", "what is a pull request", "what do i write in my first comment on an issue", "someone is already assigned to the issue what do i do", "does my college cgpa matter"]) assert.ok(forNewcomers(q), q);
  for (const q of ["Can I pause the queue?", "How do I contribute?", "Does this project take part in GSoC?", "is it open source", "what does the branch option do", "what license is this", "how are jobs assigned to workers"]) assert.ok(!forNewcomers(q), q);
  // Not named outright, so the repository is asked first.
  assert.ok(!forNewcomers("i dont understand the codebase, its too big"));
  assert.equal(afterNothing("i dont understand the codebase, its too big")?.id, "codebase");
  assert.equal(afterNothing("Can I pause the queue?"), null);
});

test("a project that isn't on the list is named as such, and a language isn't a project", () => {
  const kivy = answerStart("is kivy a good choice for gsoc");
  assert.ok(kivy.kind === "unlisted" && kivy.name === "kivy");
  assert.equal(answerStart("is jitsi good for gsoc").kind, "org");
  assert.equal(answerStart("which gsoc org is best for a python beginner").kind, "guide");
  assert.equal(answerStart("is python software foundation a good org for gsoc").kind, "org");
  for (const q of ["is it too late for gsoc", "is dsa needed for gsoc", "is there an age limit for gsoc", "is python enough for gsoc"]) assert.notEqual(answerStart(q).kind, "unlisted", q);
});
