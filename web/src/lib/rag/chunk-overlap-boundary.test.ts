import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";
import { chunkDocument } from "./chunking";

// Each prose chunk after the first starts with a short overlap copied from
// the end of the previous one. That overlap used to be cut at a fixed
// character count, so chunks began mid-word ("tting the count at fixed
// intervals…"): a junk token for keyword search and a broken first line in
// every passage a person is shown as evidence.

const readme = readFileSync(resolve(import.meta.dirname, "../../../../eval/repo-support/fixtures/p-queue.md"), "utf8");

function startsMidWord(source: string, chunk: string): string | null {
  const head = chunk.slice(0, 40);
  const at = source.indexOf(head);
  if (at <= 0) return null; // not a verbatim copy (e.g. a re-attached table header)
  return /[\p{L}\p{N}_]/u.test(source[at - 1]!) && /[\p{L}\p{N}_]/u.test(source[at]!) ? head : null;
}

test("no chunk of a real README starts in the middle of a word", () => {
  const chunks = chunkDocument(readme, { filepath: "readme.md" });
  assert.ok(chunks.length > 5);
  const broken = chunks.map((c) => startsMidWord(readme.replace(/\r\n?/g, "\n"), c.text)).filter(Boolean);
  assert.deepEqual(broken, []);
});

test("the overlap still carries context from the previous chunk", () => {
  const para = (n: number) => `Paragraph ${n} explains the queue in plain words, sentence after sentence, so a reader can follow it.`;
  const body = Array.from({ length: 60 }, (_, i) => para(i)).join("\n\n");
  const chunks = chunkDocument(body, { chunkSize: 128, overlap: 25 });
  assert.ok(chunks.length > 2);
  for (let i = 1; i < chunks.length; i++) {
    const prevTail = chunks[i - 1]!.text.slice(-200);
    const firstLine = chunks[i]!.text.split("\n")[0]!;
    assert.ok(prevTail.includes(firstLine.slice(0, 20)), `chunk ${i} lost its overlap: ${firstLine.slice(0, 40)}`);
  }
});
