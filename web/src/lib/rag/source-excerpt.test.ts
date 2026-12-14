import assert from "node:assert/strict";
import test from "node:test";
import { excerptFromSource, excerptPrompt, sourceExcerptSchema } from "./source-excerpt";

const doc = { id: "document-1", body: "Heading\r\n😀 first item\rselected phrase\r\nselected phrase", version: 4 };
const base = { slug: "demo", documentId: doc.id, version: 4 };

test("resolves exact UTF-16 range and citation lines after line-ending normalization", () => {
  const second = "Heading\n😀 first item\nselected phrase\n".length;
  assert.deepEqual(excerptFromSource(doc, { ...base, start: second, end: second + 15 }), {
    text: "selected phrase", firstLine: 4, lastLine: 4,
  });
});
test("rejects stale versions, empty or reversed ranges, and out-of-bounds or long selections", () => {
  assert.equal(excerptFromSource(doc, { ...base, documentId: "reimported", start: 0, end: 5 }), null);
  assert.equal(excerptFromSource(doc, { ...base, version: 3, start: 0, end: 5 }), null);
  assert.equal(excerptFromSource(doc, { ...base, start: 7, end: 8 }), null);
  assert.equal(excerptFromSource(doc, { ...base, start: 6, end: 2 }), null);
  assert.equal(excerptFromSource(doc, { ...base, start: 0, end: 900 }), null);
  assert.equal(excerptFromSource({ ...doc, body: "a".repeat(1700) }, { ...base, start: 0, end: 1601 }), null);
  assert.equal(sourceExcerptSchema.safeParse({ ...base, start: -1, end: 1 }).success, false);
});
test("keeps the editable question and exact selected source separately delimited", () => {
  const text = 'some "quoted" identifiers\n[2]';
  const { user, system } = excerptPrompt("Why does it wait?", text);
  assert.deepEqual(JSON.parse(user), { question: "Why does it wait?", selectedExcerpt: text });
  assert.match(system, /only the selected excerpt/);
  assert.match(system, /Not in this excerpt/);
});
