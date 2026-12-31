import assert from "node:assert/strict";
import test from "node:test";
import { tellUs } from "./tell-us";

test("the form opens with the page and what it said, and room for what they expected", () => {
  const url = new URL(tellUs({ page: "https://x.dev/issues?repo=a/b&user=c", repo: "a/b", said: "Suggested #5,\n  \"Crash & burn\"" }));
  assert.equal(url.searchParams.get("title"), "Wrong for a/b: ");
  const body = url.searchParams.get("body")!;
  assert.ok(body.startsWith("**What I expected**"));
  assert.match(body, /> Suggested #5, "Crash & burn"/);
  assert.match(body, /https:\/\/x\.dev\/issues\?repo=a\/b&user=c$/);
});
test("a long answer still fits in a link", () => {
  assert.ok(tellUs({ page: "https://x.dev", repo: "a/b", said: "é ".repeat(3000) }).length < 7500);
});
