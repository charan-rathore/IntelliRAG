import assert from "node:assert/strict";
import { resolve } from "node:path";
import { test } from "node:test";
import { EVALS } from "../components/landing/evals-data";
import { buildEvals, moves, paired, wilson } from "./landing-evals";
import { readEvalInputs } from "./landing-evals-inputs";

test("the landing's eval numbers are the committed runs (rerun scripts/landing-evals.ts if not)", () => {
  assert.deepEqual(EVALS, buildEvals(readEvalInputs(resolve(import.meta.dirname, "../../../eval"))));
});

test("the headline numbers match the eval READMEs", () => {
  const by = Object.fromEntries(EVALS.map((r) => [r.id, r.stats]));
  assert.equal(by["issues-top1"]!.base, 0.3529);
  assert.equal(by["issues-top1"]!.ours, 0.4529);
  assert.equal(by["issues-top5"]!.ours, 0.6588);
  assert.equal(by["evidence-noise"]!.ours, 0.8333);
  assert.equal(by["evidence-clean"]!.gain, 0);
  assert.equal(by["follow-ups"]!.ours, 0.8636);
  assert.equal(by["code-search"]!.ours, 0.4642);
  assert.equal(by["refusals"]!.ours, 1);
});

test("a paired interval is the mean per-question gain, and counts every question once", () => {
  const p = paired([0, 0, 1, 1, 0.5], [1, 0, 1, 0, 0.5]);
  assert.equal(p.gain, 0);
  assert.deepEqual([p.better, p.worse, p.same], [1, 1, 3]);
  assert.ok(p.ci[0] <= p.gain && p.gain <= p.ci[1]);
  assert.deepEqual(paired([0, 1], [0, 1]).ci, [0, 0]);
  assert.deepEqual(moves([0, 1, 0.5], [1, 0, 0.5]), [1, -1, 0]);
  assert.throws(() => paired([1], [1, 2]));
});

test("the same inputs give the same interval on every build", () => {
  const a = Array.from({ length: 50 }, (_, i) => (i % 3) / 2);
  const b = Array.from({ length: 50 }, (_, i) => (i % 5) / 4);
  assert.deepEqual(paired(a, b), paired(a, b));
});

test("five refusals out of five is an interval, not a certainty", () => {
  assert.deepEqual(wilson(5, 5), [0.5655, 1]);
  const r = EVALS.find((e) => e.id === "refusals")!;
  assert.equal(r.interval, "wilson");
  assert.ok(r.stats.ci[0] < 0.6);
});

test("the wrong refusals the page admits to are the ones in the run", () => {
  const run = readEvalInputs(resolve(import.meta.dirname, "../../../eval")).refusals;
  const kept = Object.values(run).flatMap((s) => s.results).filter((r) => r.answerable);
  const row = EVALS.find((e) => e.id === "refusals-hard")!;
  assert.ok(row.method.includes(`Of ${kept.length} answerable`) && row.method.includes(`wrongly refuses ${kept.filter((r) => r.refused).length}.`));
});
