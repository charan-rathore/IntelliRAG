import assert from "node:assert/strict";
import { test } from "node:test";
import { askedBy, issueIn, questionOf, replyWith } from "./issue-question";

test("an issue is found in a link or in owner/name#number, and nowhere else", () => {
  assert.deepEqual(issueIn("https://github.com/o/r/issues/12#issuecomment-3"), { repo: "o/r", number: 12 });
  assert.deepEqual(issueIn(" o/r#12 "), { repo: "o/r", number: 12 });
  for (const no of ["o/r", "https://github.com/o/r", "https://github.com/o/r/pull/12", "https://github.com/o/r/issues", "see o/r#12 please"]) assert.equal(issueIn(no), null, no);
});
test("labels in front of a title aren't part of the question", () => {
  assert.equal(askedBy("[Bug]: Please help me download chromium"), "Please help me download chromium");
  assert.equal(askedBy("Question - how do I X?"), "how do I X?");
  assert.equal(askedBy("create-vite: replace CJS"), "create-vite: replace CJS");
  assert.equal(askedBy("Docs are wrong about X"), "Docs are wrong about X");
  assert.equal(askedBy("[Bug]"), "[Bug]");
  assert.equal(askedBy("QST: how do I X?"), "how do I X?");
});
test("a tag that narrows the question stays with it", () => {
  assert.equal(askedBy("[docs] [Windows]How to make the title bar transparent?"), "How to make the title bar transparent? (Windows)");
  assert.equal(askedBy("[Feature Request][CLI] add a flag"), "add a flag (CLI)");
});
test("an issue that can't be read gives no question", async () => {
  assert.equal(await questionOf("o/r", 1, (async () => new Response("", { status: 404 })) as typeof fetch), null);
  assert.equal(await questionOf("o/r", 1, (async () => Response.json({ title: "[Bug]: how?" })) as typeof fetch), "how?");
});
test("the reply quotes the line, keeps the example whole and links to it", () => {
  assert.equal(replyWith({ quote: "Stop it.", code: "stop();", title: "Tasks [v2]", link: "https://x.dev/a#:~:text=(b)", version: "v4" }), "> Stop it.\n\n```\nstop();\n```\n\nFrom [Tasks v2](https://x.dev/a#:~:text=(b%29), for version 4.");
  assert.match(replyWith({ quote: null, code: "```js", title: "T", link: "https://x.dev", version: null }), /^````\n```js\n````/);
});
