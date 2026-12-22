import { it } from "node:test";
import assert from "node:assert/strict";
import { absentActions, askedActions } from "./asked-action";
import { refusalAnswer } from "./evidence";
import { contentTokens } from "./text";

const vocab = new Set(contentTokens("Pause the queue. A failed task rejects. Clear removes waiting tasks. Timeout per task."));

it("finds the action a question asks about", () => {
  assert.deepEqual(askedActions("How many times does p-queue retry a failed task by default?"), ["retry"]);
  assert.deepEqual(askedActions("How do I safely encrypt the tasks?"), ["encrypt"]);
  assert.deepEqual(askedActions("Does this README establish a shared limit?"), []);
});

it("an action the source has no word for is absent; an everyday synonym is not", () => {
  assert.deepEqual(absentActions("How many times does the queue retry a task?", vocab), ["retry"]);
  assert.deepEqual(absentActions("How do I halt the queue?", vocab), []);
  assert.deepEqual(absentActions("How do I empty the queue?", vocab), []);
});

it("a word that can't be a base-form verb is not the action", () => {
  // These two cost the conversation eval three follow-up answers.
  assert.deepEqual(absentActions("Does time spent waiting in the queue count?", vocab), []);
  assert.deepEqual(absentActions("Will new ones start while I wait?", vocab), []);
});

it("the refusal names the missing word", () => {
  assert.match(refusalAnswer(["retry"]), /^Not in the indexed corpus\. The source never mentions “retry”/);
  assert.doesNotMatch(refusalAnswer([]), /never mentions/);
});

it("asks for a thing the source never names", () => {
  assert.deepEqual(absentActions("Does the queue have a dashboard?", vocab), ["dashboard"]);
  assert.deepEqual(absentActions("Does a task have a longer timeout?", vocab), []);
  assert.deepEqual(absentActions("Is there a timeout for tasks?", vocab), []);
});
