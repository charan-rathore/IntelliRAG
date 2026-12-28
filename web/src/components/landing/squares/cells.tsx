import { useEffect, useRef } from "react";

/**
 * The page's one drawing system: the square from a GitHub contribution graph,
 * in GitHub's own greens. Every picture is a scene that says how bright each
 * square should be; squares ease there at their own pace, so one picture
 * dissolves into the next. Real words sit inside, one letter to a square.
 */
export const PITCH = 8;
const STEPS = 28;
const RAMP = [[15, 20, 17], [14, 68, 41], [0, 109, 50], [38, 166, 65], [57, 211, 83], [190, 246, 200]] as const;
const hue = (v: number) => { const k = Math.min(4.999, Math.max(0, v)), i = Math.floor(k), f = k - i, a = RAMP[i]!, b = RAMP[i + 1]!; return `rgb(${a.map((c, n) => Math.round(c + (b[n]! - c) * f)).join()})`; };

export class Sheet {
  goal: Float32Array; words: Array<{ x: number; y: number; t: string; tone: Tone; on: number }> = [];
  constructor(readonly cols: number, readonly rows: number) { this.goal = new Float32Array(cols * rows); }
  start() { this.goal.fill(0); this.words = []; }
  set(x: number, y: number, v: number) { if (x >= 0 && y >= 0 && x < this.cols && y < this.rows) this.goal[Math.floor(y) * this.cols + Math.floor(x)] = v; }
  fill(x: number, y: number, w: number, h: number, v: number) { for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) this.set(x + c, y + r, v); }
  frame(x: number, y: number, w: number, h: number, v: number) { for (let c = 0; c < w; c++) { this.set(x + c, y, v); this.set(x + c, y + h - 1, v); } for (let r = 0; r < h; r++) { this.set(x, y + r, v); this.set(x + w - 1, y + r, v); } }
  /** Words clear the squares they stand on. `on` is how much of them is typed, 0 to 1. */
  say(x: number, y: number, t: string, tone: Tone = "fg", on = 1) { this.fill(x, y, t.length, 1, -1); this.words.push({ x, y, t, tone, on }); }
  /** Big type, made of squares. */
  big(t: string, x: number, y: number, tall: number, v: (c: number, r: number) => number) { const m = glyphs(t, tall); for (let r = 0; r < tall; r++) for (let c = 0; c < m.w; c++) if (m.on[r * m.w + c]) this.set(x + c, y + r, v(c, r)); return m.w; }
}
type Tone = "fg" | "dim" | "hit";
const TONES: Record<Tone, string> = { fg: "#e9efea", dim: "#77847b", hit: "#7ee787" };
export type Scene = (s: Sheet, t: number) => void;

const made = new Map<string, { w: number; on: Uint8Array }>();
export function glyphs(t: string, tall: number) {
  const key = `${t}|${tall}`, was = made.get(key); if (was) return was;
  const k = 6, cv = document.createElement("canvas"), ctx = cv.getContext("2d", { willReadFrequently: true })!, font = `700 ${tall * k * 1.38}px "Geist Mono", ui-monospace, monospace`;
  ctx.font = font; const w = Math.ceil(ctx.measureText(t).width / k); cv.width = w * k; cv.height = tall * k;
  ctx.font = font; ctx.textBaseline = "alphabetic"; ctx.fillText(t, 0, tall * k - 1);
  const px = ctx.getImageData(0, 0, cv.width, cv.height).data, on = new Uint8Array(w * tall);
  for (let r = 0; r < tall; r++) for (let c = 0; c < w; c++) { let n = 0; for (let y = 0; y < k; y++) for (let x = 0; x < k; x++) n += px[((r * k + y) * cv.width + c * k + x) * 4 + 3]! > 127 ? 1 : 0; on[r * w + c] = n > k * k * 0.46 ? 1 : 0; }
  const m = { w, on }; made.set(key, m); return m;
}

/** A canvas of squares playing one scene, only while it can be seen. Still for people who asked for less motion. */
export function Cells({ scene, className = "", still = 0, label, size = PITCH }: { scene: Scene; className?: string; still?: number; label?: string; size?: number }) {
  const ref = useRef<HTMLCanvasElement>(null), live = useRef(scene);
  live.current = scene;
  useEffect(() => {
    const cv = ref.current!, ctx = cv.getContext("2d")!, calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let sheet = new Sheet(1, 1), now = new Float32Array(1), pace = new Float32Array(1), raf = 0, last = 0, from = 0, seen = false, d = 1, atlas = document.createElement("canvas");
    const gap = size * 0.15;
    const mint = () => {
      const s = Math.ceil(size * d); atlas = document.createElement("canvas"); atlas.width = s * (STEPS + 1); atlas.height = s; const a = atlas.getContext("2d")!; a.scale(d, d);
      for (let i = 0; i <= STEPS; i++) { a.fillStyle = hue((i / STEPS) * 5); a.beginPath(); a.roundRect((i * s) / d + gap, gap, size - gap * 2, size - gap * 2, size * 0.18); a.fill(); }
    };
    const paint = (dt: number) => {
      const s = Math.ceil(size * d); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height);
      for (let r = 0, i = 0; r < sheet.rows; r++) for (let c = 0; c < sheet.cols; c++, i++) {
        const g = sheet.goal[i]!; let v = now[i]!; v += (g - v) * (dt ? 1 - Math.exp(-dt * pace[i]!) : 1); now[i] = v;
        if (v < -0.4) continue;
        ctx.drawImage(atlas, Math.round((Math.max(0, v) / 5) * STEPS) * s, 0, s, s, c * size * d, r * size * d, s, s);
      }
      ctx.scale(d, d); ctx.font = '500 13.33px "Geist Mono", ui-monospace, monospace'; ctx.textBaseline = "middle";
      for (const w of sheet.words) { const n = Math.floor(w.t.length * w.on + 0.001); ctx.fillStyle = TONES[w.tone]; ctx.fillText(w.t.slice(0, n), w.x * PITCH, w.y * PITCH + PITCH / 2); if (w.on > 0 && w.on < 1) ctx.fillRect((w.x + n) * PITCH + 1, w.y * PITCH - 4, 7, 16); }
    };
    const tick = (n: number) => {
      raf = 0; if (!seen) return;
      if (n - last > 30) { const dt = Math.min(0.08, (n - last) / 1000); last = n; sheet.start(); live.current(sheet, (n - from) / 1000); paint(dt); }
      raf = requestAnimationFrame(tick);
    };
    const fit = () => {
      const b = cv.getBoundingClientRect(); if (!b.width) return; d = Math.min(2, window.devicePixelRatio || 1);
      cv.width = b.width * d; cv.height = b.height * d; sheet = new Sheet(Math.floor(b.width / size), Math.ceil(b.height / size));
      now = new Float32Array(sheet.goal.length); pace = Float32Array.from(now, () => 4 + Math.random() * 16); mint(); made.clear();
      if (calm) { sheet.start(); live.current(sheet, still); paint(0); }
    };
    const eye = new IntersectionObserver(([e]) => { const on = e!.isIntersecting; if (on && !seen) { if (!from) from = performance.now(); last = performance.now(); } seen = on && !calm; if (seen && !raf) raf = requestAnimationFrame(tick); }, { rootMargin: "80px" });
    const grow = new ResizeObserver(fit); grow.observe(cv); eye.observe(cv); void document.fonts?.load('700 20px "Geist Mono"').then(fit);
    return () => { cancelAnimationFrame(raf); eye.disconnect(); grow.disconnect(); };
  }, [still, size]);
  return <canvas ref={ref} className={`sq ${className}`} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true} />;
}
