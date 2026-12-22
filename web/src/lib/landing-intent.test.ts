import assert from "node:assert/strict";
import { test } from "node:test";
import { consoleTarget, readLabIntent } from "./landing-intent";

// The landing console has three tabs. "Search code" used to send the text to
// /lab?q=… exactly like "Ask", so it asked a question instead of searching.

test("Ask sends the question to the lab", () => {
  assert.equal(consoleTarget("ask", "Does .clear() stop running tasks?"), "/lab?q=Does+.clear%28%29+stop+running+tasks%3F");
});

test("Search code opens the lab's code search with the text, not a question", () => {
  assert.equal(consoleTarget("search", "onIdle"), "/lab?search=onIdle");
});

test("Bug → file sends the issue text as written", () => {
  assert.equal(consoleTarget("issue", "Subquery.as_sql() returns invalid SQL"), "/lab?q=Subquery.as_sql%28%29+returns+invalid+SQL");
});

test("an empty box still opens the right place", () => {
  assert.equal(consoleTarget("search", "   "), "/lab?search=");
  assert.equal(consoleTarget("ask", ""), "/lab");
});

test("the lab tells a search from a question, trims and caps the text", () => {
  assert.deepEqual(readLabIntent("https://x.dev/lab?search=onIdle"), { kind: "search", text: "onIdle" });
  assert.deepEqual(readLabIntent("https://x.dev/lab?q=%20why%20"), { kind: "ask", text: "why" });
  assert.equal(readLabIntent(`https://x.dev/lab?q=${"a".repeat(900)}`)?.text.length, 500);
  assert.deepEqual(readLabIntent("https://x.dev/lab?search="), { kind: "search", text: "" });
  assert.equal(readLabIntent("https://x.dev/lab"), null);
});
