import assert from "node:assert/strict";
import test from "node:test";
import { absentSubject } from "./coverage-pack";
import { foreignNames, otherSubject } from "./foreign-name";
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
test("a product is the subject when the question asks if it works with it", () => {
  assert.deepEqual(names("does it support kubernetes?"), ["kubernetes"]);
  assert.deepEqual(names("does this run on windows"), ["windows"]);
  assert.deepEqual(names("is it compatible with the postgres driver"), ["postgres"]);
  for (const q of ["is there a typescript example", "how do i pause the queue in python"]) assert.deepEqual(names(q), [], q);
  assert.deepEqual(foreignNames("does it support docker?", new Set(contentTokens("Run it with Docker."))), []);
});
test("a label or a contraction is not what the question is about", () => {
  const known = new Set(contentTokens("Catch output from the queue. Hide help text. Ignored paths and files are watched."));
  for (const q of ["The queue doesn't catch any output", "The queue doesn’t catch any output", "Feature Request: Way to hide help text", "Ignored Files And Folders Are Still Watched"])
    assert.deepEqual([...absentSubject(q, known), ...foreignNames(q, known)], [], q);
  assert.deepEqual(absentSubject("Feature Request: Support Kubernetes", known), ["Kubernetes"]);
  assert.deepEqual(absentSubject("How To Watch Files With Kubernetes", known), ["Kubernetes"]);
});
test("one shared word doesn't make it the same subject", () => {
  const known = new Set(contentTokens("A real world example. Pause the queue. An option for tasks."));
  assert.equal(otherSubject("who won the world cup", known).length, 1);
  for (const q of ["pause the queue", "how do I pause a task for a while?", "Mutually exclusive option"]) assert.deepEqual(otherSubject(q, known), [], q);
});
