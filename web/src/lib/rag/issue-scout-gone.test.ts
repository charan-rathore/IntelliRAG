import assert from "node:assert/strict";
import { test } from "node:test";
import { goingAway } from "./issue-scout";

const thread = (...said: Array<[boolean, string]>) => goingAway({ commentBodies: said.map((s) => s[1]), byMaintainer: said.map((s) => s[0]) });

test("Feast #5087: the maintainer said in July that the library is out, and four people asked for it after that", () => {
  assert.equal(thread(
    [false, "Hi, I'd like to work on this issue."],
    [true, "I think we are deprecating it https://github.com/feast-dev/feast/pull/6594 @jyejare Keeping great_expectations in pyproject.toml#L80 intentional ?"],
    [true, "No its not intended. We have removed it from dependencies too. Since we now have observability built in feast API, UI we are no more dependent on GE."],
    [false, "Hi! I'd love to pick this up if it's still free."],
  ), "We have removed it from dependencies too.");
});
test("other ways of saying it", () => {
  for (const s of ["We're dropping support for Python 3.8 in the next release.", "This is no longer needed.", "We won't fix this, sorry.", "The server only runs on the main thread now, so this no longer applies.", "This is working as intended.", "That is being removed in v5."]) {
    assert.ok(thread([true, s]), s);
  }
});
test("not when it's a stranger, a question, a label, or somebody wants it again", () => {
  for (const s of ["We have removed the stale label.", "I removed myself as assignee, we removed the assignment.", "Should this be removed?", "If we remove it, users break.", "Until that is removed, use the old flag.", "We are deprecating `pytest.skip()` during teardown, so the docstring should not describe it.", "The TypeScript extension removed the always-visible item.", "Removing it brought the difference back.", "This PR removes them at once for `--basetemp`.", "A tracing subscriber no longer changes the status.", "The button should be removed when the list is empty."]) assert.equal(thread([true, s]), null, s);
  assert.equal(thread([false, "This is no longer needed."]), null);
  assert.equal(thread([true, "We won't fix this now."], [true, "Actually we'd take it, PRs welcome."]), null);
});
