import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";
import { DESK_RUNS, DOC_MAP, PAGE, PASSAGES } from "../components/landing/desk-data";
import { buildDesk, buildPage, DESK_SPECS, sectionOf, shortWhy } from "./landing-desk";

const source = readFileSync(resolve(import.meta.dirname, "../../../eval/repo-support/fixtures/p-queue.md"), "utf8");

test("the desk shows what the product's retrieval does today (rerun scripts/landing-desk.ts if not)", () => {
  const { runs, map, index } = buildDesk(source, DESK_SPECS);
  assert.deepEqual(DESK_RUNS, runs);
  assert.deepEqual(DOC_MAP, map);
  assert.deepEqual(PASSAGES, index);
});

test("the background prints the README's own words, and marks exactly the cited ones", () => {
  assert.deepEqual(PAGE, buildPage(source, DESK_SPECS));
  const marked = PAGE.flatMap(([text, m]) => (m ? [text.slice(m[0], m[0] + m[1]).trim()] : [])).join(" ");
  assert.equal(marked, DESK_RUNS.flatMap((r) => r.answer.map((a) => a.quote)).join(" "));
});

test("one run is answered with citations from kept passages and one is refused with none", () => {
  const answered = DESK_RUNS.find((r) => r.outcome === "cited")!;
  const refused = DESK_RUNS.find((r) => r.outcome === "refused")!;
  const kept = new Set(answered.passages.filter((p) => p.kept).map((p) => p.chunk));
  assert.ok(answered.answer.length > 0 && answered.answer.every((a) => kept.has(a.chunk)));
  assert.equal(refused.answer.length, 0);
  assert.ok(refused.passages.every((p) => !p.kept) && refused.refusal);
});

test("an answer whose quote is not in a kept passage does not build", () => {
  assert.throws(
    () => buildDesk(source, [{ id: "x", question: DESK_SPECS[0]!.question, answer: [{ text: "t", quote: "a sentence the README never says" }] }]),
    /not in any passage the gate kept/,
  );
});

test("reasons read plainly and never contradict the score", () => {
  assert.equal(shortWhy("Rejected: calibrated 0.25 failed the support gate", 0.251), "too few distinctive words in common");
  assert.equal(shortWhy("Rejected: calibrated 0.06 failed the support gate", 0.06), "under the 0.24 floor");
  assert.equal(shortWhy("Below relative floor: 0.40 < 0.62"), "under 62% of the best");
  assert.equal(sectionOf("#### .a()\nfoo bar\n#### .b()\nthe quote here", "top", "the quote"), ".b()");
});

test("the document map has a line for every README line, each in a real passage", () => {
  assert.equal(DOC_MAP.length, source.split("\n").length);
  const passages = new Set(DOC_MAP.map((l) => l[3]));
  assert.ok(passages.size >= 15);
});
