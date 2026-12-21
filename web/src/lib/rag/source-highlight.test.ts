import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";

import { excerptFromSource, excerptHref, normalizeSourceBody, splitAtRange } from "./source-excerpt";

const LONG_FIRST_LINE = "x".repeat(300) + " the first line is long on purpose, as a wrapped paragraph in a PDF extract would be";
const BODY = [
  LONG_FIRST_LINE,
  "",
  "## Timeouts",
  "",
  "The default timeout is 30 seconds. Raise it with the timeout flag.",
  "",
  "## Retries",
  "",
  "A failed request is retried twice before the error surfaces.",
].join("\n");

const doc = { id: "doc-1", slug: "guide", version: 3, body: BODY, title: "Guide" };

function rangeOf(body: string, text: string) {
  const start = body.indexOf(text);
  assert.ok(start >= 0, `fixture must contain ${JSON.stringify(text)}`);
  return { start, end: start + text.length };
}

test("a selected passage is marked exactly where it was selected", () => {
  const passage = "The default timeout is 30 seconds.";
  const { start, end } = rangeOf(BODY, passage);
  const split = splitAtRange(BODY, start, end);
  assert.ok(split);
  assert.equal(split.marked, passage);
  assert.equal(split.before + split.marked + split.after, BODY, "nothing is lost or duplicated");
});

test("the range survives the trip through the server's excerpt and back", () => {
  const passage = "A failed request is retried twice before the error surfaces.";
  const { start, end } = rangeOf(BODY, passage);
  const excerpt = excerptFromSource(doc, { slug: doc.slug, documentId: doc.id, version: doc.version, start, end });
  assert.ok(excerpt);
  assert.equal(excerpt.text, passage);
  const split = splitAtRange(doc.body, start, end);
  assert.ok(split);
  assert.equal(split.marked, excerpt.text, "the page marks the text the server answered about");
  assert.equal(excerpt.firstLine, 9, "the passage starts on line 9 of the document");
});

test("a CRLF body is measured in the same space it is marked in", () => {
  const crlf = BODY.replace(/\n/g, "\r\n");
  const normalised = normalizeSourceBody(crlf);
  const passage = "The default timeout is 30 seconds.";
  const { start, end } = rangeOf(normalised, passage);
  const split = splitAtRange(crlf, start, end);
  assert.ok(split, "offsets measured on the normalised body mark the same text in the stored body");
  assert.equal(split.marked, passage);
});

test("an emoji before the passage does not shift the mark", () => {
  const body = "Status: rocket shipped.\n\nThe default timeout is 30 seconds.\n";
  const passage = "The default timeout is 30 seconds.";
  const { start, end } = rangeOf(body, passage);
  const split = splitAtRange(body, start, end);
  assert.ok(split);
  assert.equal(split.marked, passage);
});

test("a range that cannot be marked is refused rather than marking the wrong text", () => {
  assert.equal(splitAtRange(BODY, 10, 10), null, "empty range");
  assert.equal(splitAtRange(BODY, 20, 10), null, "reversed range");
  assert.equal(splitAtRange(BODY, -1, 10), null, "negative start");
  assert.equal(splitAtRange(BODY, 0, BODY.length + 1), null, "past the end");
  const blank = BODY.indexOf("\n\n");
  assert.equal(splitAtRange(BODY, blank, blank + 2), null, "whitespace only");
  assert.equal(splitAtRange(BODY, 1.5, 10), null, "non-integer offsets");
});

test("the citation link carries the range it will mark", () => {
  assert.equal(excerptHref("guide", 40, 72, 3), "/sources/guide?start=40&end=72&v=3");
  assert.equal(excerptHref("a b/c", 1, 2, 1), "/sources/a%20b%2Fc?start=1&end=2&v=1");
});

test("the page marks the range it is given, and only that range", () => {
  // The repo has no DOM test runner, so this checks the wiring rather than a
  // rendered tree: the page splits the body at the range it was handed and puts
  // the mark around the marked part alone.
  const source = readFileSync(new URL("../../components/rag/source-excerpt-reader.tsx", import.meta.url), "utf8");
  assert.match(source, /citedHighlight\(doc, highlight\)/);
  assert.match(source, /<mark ref=\{markRef\} data-cited-passage/);
  assert.match(source, /\{marked\.before\}/);
  assert.match(source, /\{marked\.marked\}/);
  assert.match(source, /\{marked\.after\}/);
  assert.match(source, /scrollIntoView\(\{ block: "center" \}\)/);
  assert.match(source, /href=\{excerptHref\(doc\.slug, active\.start, active\.end, active\.version\)\}/);
});
