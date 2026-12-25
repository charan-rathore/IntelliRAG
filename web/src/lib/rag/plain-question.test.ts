import assert from "node:assert/strict";
import { test } from "node:test";
import { plainQuestion } from "./plain-question";

test("what surrounds a question goes", () => {
  for (const q of ["hey, how do I install it?", "Hello! how do I install it?", "hi there how do I install it?", "can someone tell me how do I install it?", "I'm new here. how do I install it?", "how do I install it? thanks!", "how do I install it please?", "**how do I install it?**", "\u201chow do I install it?\u201d", "- how do I install it?", "quick question: how do I install it?", "Sorry, does anyone know how do I install it? Thanks in advance"]) assert.equal(plainQuestion(q), "how do I install it?", q);
});
test("what belongs to it stays", () => {
  for (const q of ["hello world example", "all tasks finish?", "hi-res images?", "How do I say thanks?", "is there a thank you page", "`idle` never fires when `queue` is empty", "\"a b\" and \"c d\" flags", "I am newly seeing error 5", "please", "hey", "thanks", ""]) assert.equal(plainQuestion(q), q, q);
});
test("a long line of symbols doesn't hold everything up", () => {
  for (const q of ["* ".repeat(8000), "!".repeat(8000) + "a", " , please".repeat(4000) + " x", `"${"a ".repeat(8000)}`]) {
    const t = performance.now(); plainQuestion(q);
    assert.ok(performance.now() - t < 1000, `${q.slice(0, 10)} took ${Math.round(performance.now() - t)} ms`);
  }
});
