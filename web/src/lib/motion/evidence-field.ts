/**
 * The landing hero's live background: what IntelliRAG does, drawn as a loop.
 *
 * The field is pages of faint text lines (passages). Every few seconds a query
 * sweeps across it: a handful of passages light up (retrieval), most fall back
 * and one to three turn highlighter yellow (the gate), and a thread carries
 * each citation into the question box's brackets. Then it rests.
 *
 * Pure and deterministic (seeded), so the scene is testable without a canvas;
 * evidence-field.tsx only draws what `frameAt` returns.
 */
import { EASE_OUT, rng, span, type Vec2 } from "./curves";

export const CYCLE_SECONDS = 5.6;

/** An ellipse, as fractions of the canvas, kept empty for the headline. */
export interface Clear { x: number; y: number; rx: number; ry: number }

export interface Passage { x: number; y: number; len: number; alpha: number; /** Which source line it shows, in reading order per column. */ line: number }

export interface Cycle { candidates: number[]; cited: number[]; sweep: 1 | -1 }

export interface Frame {
  /** Candidate index → brightness 0..1 while retrieval is looking at it. */
  lit: Map<number, number>;
  /** Cited passages and how far the highlighter has drawn across them. */
  marks: Array<{ index: number; progress: number; alpha: number }>;
  threads: Array<{ from: Vec2; to: Vec2; out: Vec2; inn: Vec2; progress: number; alpha: number }>;
  /** The query's sweep across the page while retrieval runs (x in px), or null. */
  beam: { x: number; alpha: number } | null;
}

const COL = 236; // column width of a "page" of README text
const GUTTER = 40;
const LINE = 16; // line pitch
const MAX_LINES = 700;

function ellipse(x: number, y: number, w: number, h: number, c: Clear) {
  const dx = (x / w - c.x) / c.rx;
  const dy = (y / h - c.y) / c.ry;
  return Math.sqrt(dx * dx + dy * dy);
}

/** Pages of text lines, paragraphs of 2–6 lines, none inside `clear`. */
export function layoutPassages(w: number, h: number, seed: number, clear: Clear): Passage[] {
  const r = rng(seed);
  const out: Passage[] = [];
  const cols = Math.max(1, Math.floor((w + GUTTER) / (COL + GUTTER)));
  const x0 = (w - (cols * (COL + GUTTER) - GUTTER)) / 2;
  for (let c = 0; c < cols; c++) {
    const x = x0 + c * (COL + GUTTER);
    let y = 10 + r() * 30;
    let line = Math.floor(r() * 400); // each column starts somewhere else in the document
    while (y < h - 6) {
      const n = 2 + Math.floor(r() * 5);
      for (let i = 0; i < n && y < h - 6; i++, y += LINE, line++) {
        const last = i === n - 1;
        let a = x;
        let b = Math.min(x + Math.round(COL * (last ? 0.25 + r() * 0.4 : 0.7 + r() * 0.3)), w);
        // A line that runs into the clear zone is cut at its edge, like text
        // wrapping around the headline, rather than dropped.
        while (b - a >= 20 && ellipse(b, y, w, h, clear) < 1.04) b -= 6;
        while (b - a >= 20 && ellipse(a, y, w, h, clear) < 1.04) a += 6;
        if (b - a < 20) continue;
        const e = Math.min(ellipse(a, y, w, h, clear), ellipse(b, y, w, h, clear));
        // Fade in from the clear zone's edge so the field frames the headline.
        const alpha = Math.min(1, (e - 1.04) / 0.3 + 0.4);
        out.push({ x: Math.round(a), y: Math.round(y), len: Math.floor(b - Math.round(a)), alpha, line });
      }
      y += LINE * (0.8 + r() * 1.4);
      line += 1;
    }
  }
  if (out.length <= MAX_LINES) return out;
  const keep = MAX_LINES / out.length;
  const thin = rng(seed ^ 0x9e3779b9);
  return out.filter(() => thin() < keep);
}

/** Which passages cycle `k` retrieves and which of them it cites. */
export function cycleAt(lines: Passage[], k: number): Cycle {
  const r = rng(0x51ed ^ (k * 2654435761));
  // Cite only lines that are fully visible: not under the nav, not in the fade.
  let top = Infinity, bottom = -Infinity;
  for (const l of lines) { top = Math.min(top, l.y); bottom = Math.max(bottom, l.y); }
  const height = bottom - top;
  const pool = lines
    .map((l, i) => i)
    .filter((i) => lines[i]!.alpha > 0.45 && lines[i]!.y > top + height * 0.2 && lines[i]!.y < top + height * 0.76);
  const from = pool.length ? pool : lines.map((_, i) => i);
  const candidates: number[] = [];
  const want = Math.min(from.length, 6 + Math.floor(r() * 4));
  while (candidates.length < want) {
    const i = from[Math.floor(r() * from.length)]!;
    if (!candidates.includes(i)) candidates.push(i);
  }
  const n = Math.min(candidates.length, 1 + Math.floor(r() * 3));
  return { candidates, cited: candidates.slice(0, n), sweep: r() < 0.5 ? 1 : -1 };
}

function sweepPos(l: Passage, xs: [number, number], dir: 1 | -1) {
  const u = (l.x - xs[0]) / Math.max(1, xs[1] - xs[0]);
  return dir === 1 ? u : 1 - u;
}

/** Everything that is lit, marked or travelling at time `t` (seconds). */
export function frameAt(lines: Passage[], t: number, target: { left: Vec2; right: Vec2 }): Frame {
  const frame: Frame = { lit: new Map(), marks: [], threads: [], beam: null };
  if (!lines.length) return frame;
  const k = Math.floor(t / CYCLE_SECONDS);
  const p = t / CYCLE_SECONDS - k;
  const c = cycleAt(lines, k);
  let minX = Infinity, maxX = -Infinity;
  for (const l of lines) { minX = Math.min(minX, l.x); maxX = Math.max(maxX, l.x); }
  const settle = 1 - span(p, 0.8, 0.97);
  if (p < 0.3) {
    const u = span(p, 0.02, 0.26);
    const x = minX + (c.sweep === 1 ? u : 1 - u) * (maxX - minX);
    frame.beam = { x, alpha: Math.sin(Math.PI * u) };
  }

  // 0–0.28: the sweep crosses the field and lights each candidate as it passes.
  for (const i of c.candidates) {
    const at = 0.02 + 0.22 * sweepPos(lines[i]!, [minX, maxX], c.sweep);
    const on = EASE_OUT(span(p, at, at + 0.05));
    const cited = c.cited.includes(i);
    const off = cited ? 0 : span(p, 0.3, 0.38); // the gate drops the rest
    const b = on * (1 - off) * (cited ? settle : 1);
    if (b > 0.01 && (p < 0.3 || !cited)) frame.lit.set(i, b);
  }
  // 0.3–0.4: the gate. Cited passages get the highlighter, left to right.
  if (p >= 0.3) {
    for (const i of c.cited) {
      frame.marks.push({ index: i, progress: EASE_OUT(span(p, 0.3, 0.4)), alpha: settle });
    }
  }
  // 0.42–0.8: each citation travels into the nearer bracket of the box.
  if (p >= 0.42 && p < 0.97) {
    c.cited.forEach((i, n) => {
      const l = lines[i]!;
      const toLeft = l.x + l.len / 2 < (target.left.x + target.right.x) / 2;
      const to = toLeft ? target.left : target.right;
      const from = toLeft ? { x: l.x + l.len + 4, y: l.y - 4 } : { x: l.x - 4, y: l.y - 4 };
      const dx = to.x - from.x;
      const start = 0.42 + n * 0.05;
      frame.threads.push({
        from,
        to,
        out: { x: dx * 0.45, y: 0 },
        inn: { x: -Math.sign(dx) * 60, y: 0 },
        progress: EASE_OUT(span(p, start, start + 0.3)),
        alpha: settle,
      });
    });
  }
  return frame;
}

/** For prefers-reduced-motion: one still, a couple of citations, no threads. */
export function staticFrame(lines: Passage[]): Frame {
  const c = cycleAt(lines, 0);
  return { lit: new Map(), marks: c.cited.map((index) => ({ index, progress: 1, alpha: 1 })), threads: [], beam: null };
}
