import assert from "node:assert/strict";
import { test } from "node:test";
import { agreementRrf, agreementWeight, chooseWeight, weightedRrf } from "./bench-fusion.mjs";

test("at weight 1 it is plain reciprocal rank fusion", () => {
  const dense = ["a", "b", "c"], kw = ["c", "d", "a"];
  // a: 1/61 + 1/63, c: 1/63 + 1/61, b: 1/62, d: 1/62 → a and c tie, dense order breaks it
  assert.deepEqual(weightedRrf(dense, kw, 1, 60, 4), ["a", "c", "b", "d"]);
});

test("a higher dense weight lets the dense ranking lead", () => {
  const dense = ["x", "y", "z"], kw = ["z", "y", "x"];
  assert.equal(weightedRrf(dense, kw, 1, 60, 3)[0], "x"); // tie resolved by dense order
  assert.deepEqual(weightedRrf(dense, kw, 3, 60, 3), ["x", "y", "z"]);
  assert.deepEqual(weightedRrf(dense, kw, 0.2, 60, 3), ["z", "y", "x"]);
});

test("the weight is chosen on tuning cases, and a tie keeps the product default of 1", () => {
  const score = (w) => ({ 0.5: 0.30, 1: 0.40, 2: 0.40, 3: 0.35 })[w];
  assert.deepEqual(chooseWeight([0.5, 1, 2, 3], score), { weight: 1, score: 0.40 });
  assert.deepEqual(chooseWeight([1, 2], (w) => (w === 2 ? 0.5 : 0.4)), { weight: 2, score: 0.5 });
});

test("agreement fusion: BM25 counts fully at half overlap, not at all with none", () => {
  const dense = Array.from({ length: 20 }, (_, i) => `d${i}`);
  const disjoint = Array.from({ length: 20 }, (_, i) => `k${i}`);
  const half = [...dense.slice(0, 10), ...disjoint.slice(0, 10)];
  assert.equal(agreementWeight(dense, disjoint), 0);
  assert.equal(agreementWeight(dense, half), 1);
  assert.equal(agreementWeight(dense, [...dense.slice(0, 5), ...disjoint.slice(0, 15)]), 0.5);
  // No overlap: dense's ranking exactly, and BM25-only passages never appear.
  assert.deepEqual(agreementRrf(dense, disjoint, 60, 20), dense);
  // Half overlap: identical to the product's equal-weight fusion.
  assert.deepEqual(agreementRrf(dense, half, 60, 30), weightedRrf(dense, half, 1, 60, 30));
});
