import test from "node:test";
import assert from "node:assert/strict";
import * as J from "@/components/landing/journey-data";

test("the line the docs step points at is one of the lines it shows, and they run in order", () => {
  const lines = J.ASKED.lines.map(([n]) => n);
  assert.deepEqual(lines, lines.map((_, i) => lines[0]! + i));
  assert.ok(([] as number[]).concat(J.ASKED.hit as number | number[]).every((n) => lines.includes(n)));
});
