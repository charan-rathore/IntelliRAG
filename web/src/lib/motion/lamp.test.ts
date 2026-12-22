import assert from "node:assert/strict";
import test from "node:test";
import { springTo } from "./lamp";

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
