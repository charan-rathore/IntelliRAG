import assert from "node:assert/strict";
import { test } from "node:test";

import { answerExcerpt } from "./extractive";

// Before this path existed the endpoint returned kind "excerpt" for every
// question, so a person without a model got the quote and "a model is not
// configured here". These cases are the three answers the excerpt can give.

const TIMEOUTS = [
  "## Timeouts",
  "",
  "The default timeout is 30 seconds. Raise it with the timeout flag when a request legitimately runs long.",
  "",
  "## Retries",
  "",
  "A failed request is retried twice before the error surfaces.",
].join("\n");

test("an excerpt that contains the answer answers from it", () => {
  const result = answerExcerpt("what is the default timeout?", TIMEOUTS);
  assert.equal(result.kind, "answer");
  if (result.kind !== "answer") return;
  assert.match(result.answer, /The default timeout is 30 seconds\./);
  assert.match(result.answer, /\*\*Timeouts\*\*/, "the sentence keeps the heading it belongs to");
  assert.doesNotMatch(result.answer, /retried twice/, "a sentence that does not speak to the question is not quoted");
  assert.match(result.answer, /Quoted from the selected excerpt/, "the reader is told it is a quote, not a generated answer");
});

test("the panel's default question is answered by saying what the excerpt says", () => {
  const result = answerExcerpt("What does this excerpt mean in plain language?", TIMEOUTS);
  assert.equal(result.kind, "answer", "a question about the passage itself is answerable from the passage");
  if (result.kind !== "answer") return;
  assert.match(result.answer, /^What the excerpt says:/);
  assert.match(result.answer, /\*\*Timeouts\*\*/, "the opening sentence keeps the heading it sits under");
  assert.match(result.answer, /The default timeout is 30 seconds\./);
  assert.match(result.answer, /Quoted from the selected excerpt/, "a summary is labelled as a quote, not a generated answer");
});

test("other explain-this phrasings are answered the same way", () => {
  for (const question of ["explain this", "summarise this passage", "what is this saying?", "overview"]) {
    const result = answerExcerpt(question, TIMEOUTS);
    assert.equal(result.kind, "answer", `${question} asks about the passage, not about a subject in it`);
  }
});

test("explain-this plus a subject term is a real question again", () => {
  const result = answerExcerpt("explain the timeout", TIMEOUTS);
  assert.equal(result.kind, "answer");
  if (result.kind !== "answer") return;
  assert.match(result.answer, /^What the excerpt says about this:/, "a subject question uses the term-matched answer, not the summary");
  const missing = answerExcerpt("explain the pgbouncer pooling", ["Pods sat Pending because of resource fragmentation."].join("\n"));
  assert.equal(missing.kind, "unsupported", "a subject the excerpt does not address still refuses");
});

test("an excerpt that does not contain the answer refuses instead of quoting the nearest sentence", () => {
  const result = answerExcerpt("what is the default timeout?", [
    "Pods sat Pending because resource fragmentation left 2 CPUs on one node and 4Gi of memory on another.",
  ].join("\n"));
  assert.equal(result.kind, "unsupported");
});

test("a selection with no prose has nothing to answer from and stays a quote", () => {
  const result = answerExcerpt("what does this do?", ["```ts", "const retries = 3;", "```"].join("\n"));
  assert.equal(result.kind, "excerpt");
});

test("a question with no subject terms at all asks about the passage, so it is summarised", () => {
  const result = answerExcerpt("what is it?", TIMEOUTS);
  assert.equal(result.kind, "answer");
  if (result.kind !== "answer") return;
  assert.match(result.answer, /^What the excerpt says:/);
});
