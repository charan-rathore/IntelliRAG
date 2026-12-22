import { test } from "node:test";
import assert from "node:assert/strict";
import { lampTarget, springTo, VISIT_SECONDS, type LampScene } from "./lamp";

const scene = (o: Partial<LampScene> = {}): LampScene => ({
  stage: "answer", refused: false, typing: false, elapsed: 9,
  console: { x: 0, y: 300, w: 500, h: 200 }, card: { x: 800, y: 100, w: 500, h: 400 },
  map: { x: 600, y: 100, w: 160, h: 540 }, band: { x: 0, y: 700, w: 1400, h: 140 }, found: { x: 700, y: 760 }, kept: [{ x: 640, y: 200 }, { x: 700, y: 300 }], ...o,
});

test("the gate drops the lamp onto each kept passage in turn, never the gap between them", () => {
  const visit = (elapsed: number) => { const l = lampTarget(scene({ stage: "gate", elapsed })); return [l.x, l.y]; };
  assert.deepEqual(visit(0), [640, 200]);
  assert.deepEqual(visit(VISIT_SECONDS + 0.01), [700, 300]);
  assert.deepEqual(visit(30), [700, 300], "it rests on the last one");
  for (const stage of ["ask", "search", "answer"] as const) assert.ok(lampTarget(scene({ stage })).height > lampTarget(scene({ stage: "gate" })).height, stage);
});

test("the search reads across the source and stays inside its band", () => {
  assert.equal(lampTarget(scene({ stage: "search", elapsed: 0 })).x, 0);
  assert.equal(lampTarget(scene({ stage: "search", elapsed: 5 })).x, 1400);
  for (let t = 0; t < 2; t += 0.05) { const { y } = lampTarget(scene({ stage: "search", elapsed: t })); assert.ok(y >= 700 && y <= 840, `${t}: ${y}`); }
});

test("the answer rests the lamp on the words it cites", () => {
  const l = lampTarget(scene());
  assert.deepEqual([l.x, l.y], [700, 760]);
});

test("a refusal lifts and dims the lamp instead of pointing at a passage", () => {
  const no = lampTarget(scene({ refused: true, kept: [] }));
  const yes = lampTarget(scene());
  assert.ok(no.height > yes.height && no.power < yes.power);
});

test("a visitor in the question box outranks the replay", () => {
  assert.deepEqual(lampTarget(scene({ typing: true, stage: "gate" })), lampTarget(scene({ stage: "ask" })));
});

test("without the map, as on a phone, the gate and the answer light the cited words", () => {
  for (const stage of ["gate", "answer"] as const) assert.equal(lampTarget(scene({ stage, map: null })).x, 700);
});

test("the spring lands without overshoot and does not depend on frame rate", () => {
  const run = (fps: number) => {
    let x = 0, v = 0, top = 0;
    for (let i = 0; i < fps * 2; i++) { [x, v] = springTo(x, v, 100, 7, 1 / fps); top = Math.max(top, x); }
    return { x, top };
  };
  const slow = run(30), fast = run(120);
  assert.ok(slow.top <= 100 && fast.top <= 100);
  assert.ok(Math.abs(slow.x - fast.x) < 1e-6 && Math.abs(fast.x - 100) < 0.01);
});
