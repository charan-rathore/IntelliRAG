import assert from "node:assert/strict";
import { test } from "node:test";
import { CYCLE_SECONDS, cycleAt, frameAt, layoutPassages, staticFrame, type Clear } from "./evidence-field";

const W = 1440;
const H = 900;
const clear: Clear = { x: 0.5, y: 0.45, rx: 0.34, ry: 0.42 };
const target = { left: { x: 300, y: 630 }, right: { x: 1140, y: 630 } };

function inClear(x: number, y: number, c: Clear, w = W, h = H) {
  const dx = (x / w - c.x) / c.rx;
  const dy = (y / h - c.y) / c.ry;
  return dx * dx + dy * dy < 1;
}

test("passages stay inside the canvas and out of the headline's clear zone", () => {
  const lines = layoutPassages(W, H, 7, clear);
  assert.ok(lines.length > 40, `expected a full field, got ${lines.length}`);
  for (const l of lines) {
    assert.ok(l.x >= 0 && l.x + l.len <= W && l.y >= 0 && l.y <= H, "line off canvas");
    assert.ok(!inClear(l.x, l.y, clear) && !inClear(l.x + l.len, l.y, clear), "line inside the clear zone");
    assert.ok(l.alpha > 0 && l.alpha <= 1);
  }
});

test("each column reads as running text: consecutive lines follow the document", () => {
  const lines = layoutPassages(W, H, 4, clear);
  for (let i = 1; i < lines.length; i++) {
    const a = lines[i - 1]!, b = lines[i]!;
    if (a.x === b.x && b.y - a.y === 16) assert.equal(b.line, a.line + 1);
  }
});

test("the same seed lays out the same field", () => {
  assert.deepEqual(layoutPassages(W, H, 3, clear), layoutPassages(W, H, 3, clear));
});

test("the field stays cheap on a large screen", () => {
  assert.ok(layoutPassages(2560, 1440, 1, clear).length <= 700);
});

test("each cycle cites one to three passages, all of them retrieved candidates", () => {
  const lines = layoutPassages(W, H, 11, clear);
  for (let k = 0; k < 40; k++) {
    const c = cycleAt(lines, k);
    assert.ok(c.cited.length >= 1 && c.cited.length <= 3, `cycle ${k} cited ${c.cited.length}`);
    for (const i of c.cited) assert.ok(c.candidates.includes(i), "cited a passage retrieval never surfaced");
    assert.equal(new Set(c.candidates).size, c.candidates.length);
  }
});

test("a cycle scans, gates, then threads each citation into the question box", () => {
  const lines = layoutPassages(W, H, 5, clear);
  const k = 2;
  const c = cycleAt(lines, k);
  const t0 = k * CYCLE_SECONDS;
  const scan = frameAt(lines, t0 + CYCLE_SECONDS * 0.18, target);
  assert.ok(scan.lit.size > 0 && scan.marks.length === 0 && scan.threads.length === 0, "scan phase lights candidates only");
  assert.ok(scan.beam && scan.beam.alpha > 0, "the query sweep is visible while retrieval runs");
  const gate = frameAt(lines, t0 + CYCLE_SECONDS * 0.36, target);
  assert.deepEqual(gate.marks.map((m) => m.index).sort(), [...c.cited].sort());
  const thread = frameAt(lines, t0 + CYCLE_SECONDS * 0.7, target);
  assert.equal(thread.threads.length, c.cited.length);
  for (const th of thread.threads) {
    const end = th.to;
    assert.ok((end.x === target.left.x && end.y === target.left.y) || (end.x === target.right.x && end.y === target.right.y), "thread must end on the bracket");
  }
  assert.equal(thread.beam, null);
  const rest = frameAt(lines, t0 + CYCLE_SECONDS * 0.995, target);
  assert.equal(rest.threads.length, 0);
});

test("reduced motion gets one still frame with a citation and nothing moving", () => {
  const lines = layoutPassages(W, H, 9, clear);
  const f = staticFrame(lines);
  assert.ok(f.marks.length >= 1 && f.marks.every((m) => m.progress === 1));
  assert.equal(f.threads.length, 0);
});
