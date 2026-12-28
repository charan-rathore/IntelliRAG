import { test } from "node:test";
import assert from "node:assert/strict";
import { attempts, closes, report } from "../../integrations/prove/attempts.mjs";

test("reads the issues a pull request closes, and nothing else", () => {
  assert.deepEqual(closes("Fixes #12 and closes: #13. See #14.", "o/r"), [12, 13]);
  assert.deepEqual(closes("resolves https://github.com/O/R/issues/9", "o/r"), [9]);
  assert.deepEqual(closes("fixes other/repo#5\n<!-- Fixes #1 -->\n```\nfixes #2\n```\nprefixes #3", "o/r"), []);
  assert.deepEqual(closes(null, "o/r"), []);
});
const pr = (number, body, login, state = "closed", merged_at = null, created_at = "2026-01-01") => ({ number, body, user: { login }, state, created_at, html_url: `https://x/${number}`, pull_request: { merged_at } });
test("lists earlier attempts by other people, and leaves out mentions, later ones and your own", async () => {
  const ask = async () => ({ items: [pr(3, "Fixes #1", "ann", "open"), pr(4, "Fixes #1", "bob"), pr(5, "see 1", "cy"), pr(6, "Fixes #1", "me"), pr(9, "Fixes #1", "dee", "open", null, "2026-03-01"), pr(7, "Fixes #1", "me2")] });
  const r = await attempts({ repo: "o/r", number: 7, body: "Fixes #1", author: "me", created: "2026-02-01", ask });
  assert.deepEqual(r.earlier.map((e) => [e.number, e.state]), [[4, "closed"], [3, "open"]]);
  assert.match(report(r), /tried 2 times before/); assert.match(report(r), /the one that's open\?/);
});
test("no issue named, no lookup and no noise", async () => {
  const r = await attempts({ repo: "o/r", number: 7, body: "tidy up", author: "me", created: "2026-02-01", ask: () => assert.fail("asked GitHub") });
  assert.equal(report(r), "");
});
