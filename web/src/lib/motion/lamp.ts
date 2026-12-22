/** Motion with weight, for the hero's lamp (components/landing/paper-scene.tsx). */

/**
 * A critically damped spring, solved exactly, so the lamp has weight: it
 * leaves slowly, arrives without overshoot, and moves the same at 30 or 120 fps.
 */
export function springTo(x: number, v: number, target: number, omega: number, dt: number): [number, number] {
  const e = Math.exp(-omega * dt);
  const d = x - target;
  const c = v + omega * d;
  return [target + (d + c * dt) * e, (v - omega * c * dt) * e];
}
