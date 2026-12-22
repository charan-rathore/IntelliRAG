import assert from "node:assert/strict";
import test from "node:test";
import { foreignNames } from "./foreign-name";
import { contentTokens } from "./text";

const vocab = new Set(contentTokens("p-queue runs promises. Pause the queue, use async functions, automatically pipeline requests, set an item's order."));
const names = (q: string) => foreignNames(q, vocab);

test("a name the source never uses is what the question is about", () => {
  assert.deepEqual(names("Support deno"), ["deno"]);
  assert.deepEqual(names("how connect to twemproxy"), ["twemproxy"]);
  assert.deepEqual(names("AsyncLocalStorage execution context not propagated correctly"), ["AsyncLocalStorage"]);
});
test("an ordinary word the source happens not to use is not a name", () => {
  for (const q of ["Is it feasible to change this on the fly?", "Why is documentation not working as expected?", "How do I run several commands atomically?"]) assert.deepEqual(names(q), [], q);
});
test("other forms and typos of the source's own words are not names", () => {
  for (const q of ["how to use pipeling", "How do I unpause it?", "How do I reorder queued promises?"]) assert.deepEqual(names(q), [], q);
});
