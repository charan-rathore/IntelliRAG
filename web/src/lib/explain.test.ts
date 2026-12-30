import assert from "node:assert/strict";
import { describe as suite, it } from "node:test";
import { asks, describe, namesIn, NOTHING, stillAsks } from "./explain";
import type { Review } from "./pr-review-run";

const r = {
  issues: [17467], asked: [], touched: ["packages/vite/src/node/utils.ts", "packages/vite/src/node/__tests__/utils.spec.ts"], lines: { code: 6, tests: 12, docs: 0, made: 0 },
  earlier: [{ number: 90, issue: 17467, url: "", state: "closed" as const }, { number: 91, issue: 17467, url: "", state: "merged" as const }],
} satisfies Pick<Review, "issues" | "asked" | "touched" | "lines" | "earlier">;

suite("say it before they ask", () => {
  it("asks about this change, not changes in general", () => {
    const [, why, know, again] = asks(r);
    assert.deepEqual(namesIn(r), ["utils.ts"]);
    assert.match(why!.hint, /`utils\.ts`/);
    assert.match(know!.hint, /12 lines of tests/);
    assert.match(again!.ask, /#90\?/);
    assert.equal(asks({ ...r, earlier: null }).length, 3);
  });
  it("notices an answer that could be about anything", () => {
    assert.match(stillAsks("why", "The logic was wrong in some edge cases, so I corrected it.", r)!, /`utils\.ts`/);
    assert.equal(stillAsks("why", "isInNodeModules in utils only looked for the letters, so node_modules_bug matched too.", r), null);
    assert.match(stillAsks("broke", "It broke", r)!, /short/);
  });
  it("wants to hear what was run", () => {
    assert.match(stillAsks("know", "I looked at it carefully and I am sure it works now.", r)!, /ran/);
    assert.equal(stillAsks("know", "The new test failed before the change and passes with it.", r), null);
  });
  it("adds no words of its own to what was wrong", () => {
    const text = describe({ ...NOTHING, broke: "A folder called node_modules_bug is ignored.", why: "It matched the letters." }, r);
    assert.equal(text, "Fixes #17467\n\nA folder called node_modules_bug is ignored.\n\n**Why it happened**\n\nIt matched the letters.");
  });
});
