/**
 * The landing's one light. A lamp hangs over the desk and points at whatever
 * the product is attending to: the question, the document while it's searched,
 * the lines that passed the gate, the answer they support. When nothing
 * passes, it lifts and dims, because there is nothing to point at.
 *
 * Pure: evidence-field.tsx measures the page and draws what this returns.
 */
import { clamp01, lerp } from "./curves";

export type LampStage = "ask" | "search" | "gate" | "answer";
export type Rect = { x: number; y: number; w: number; h: number };
/** Where the lamp is over the desk, how high it hangs (px) and how bright it is. */
export type Lamp = { x: number; y: number; height: number; power: number };
export type LampScene = {
  stage: LampStage;
  refused: boolean;
  /** The visitor is in the question box: that outranks the replay. */
  typing: boolean;
  /** Seconds since this stage began. */
  elapsed: number;
  console: Rect;
  card: Rect;
  /** The document map, when the layout shows it. */
  map: Rect | null;
  /** Where the kept passages sit, best first, in the same space as the rects. */
  kept: Array<{ x: number; y: number }>;
};

export const SWEEP_SECONDS = 1.1;
export const VISIT_SECONDS = 0.62;
const centre = (r: Rect) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

export function lampTarget(s: LampScene): Lamp {
  const question = { ...centre(s.console), height: 400, power: 1 };
  if (s.typing || s.stage === "ask") return question;
  const card = centre(s.card);
  // No map on narrow screens: the desk's card is where the work shows.
  if (!s.map) return s.refused && s.stage !== "search" ? { ...card, height: 640, power: 0.6 } : { ...card, height: 400, power: 1 };
  const doc = centre(s.map);
  if (s.stage === "search") {
    // The map lights column by column; the lamp crosses with it, reading
    // down and back up the page as it goes.
    const u = clamp01(s.elapsed / SWEEP_SECONDS);
    return { x: lerp(s.map.x, s.map.x + s.map.w, u), y: doc.y - Math.cos(u * Math.PI * 2) * s.map.h * 0.28, height: 210, power: 1.1 };
  }
  if (s.refused || !s.kept.length) return { ...doc, height: s.stage === "gate" ? 420 : 660, power: s.stage === "gate" ? 0.75 : 0.55 };
  // Passages can sit pages apart, and halfway between them is nothing. So the
  // lamp drops onto each one in rank order and rests on the last.
  if (s.stage === "gate") {
    const i = Math.min(s.kept.length - 1, Math.max(0, Math.floor(s.elapsed / VISIT_SECONDS)));
    return { ...s.kept[i]!, height: 120, power: 1.25 };
  }
  const k = s.kept[0]!;
  // The answer: one pool that holds the evidence and the words it supports.
  return { x: lerp(k.x, card.x, 0.55), y: lerp(k.y, card.y, 0.6), height: 330, power: 1.1 };
}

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
