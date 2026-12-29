import { useEffect, useRef } from "react";

/**
 * What runs down the edges of a page. Each page gets the piece of GitHub it is
 * about, drawn in the contribution graph's own squares, and it answers what the
 * reader does: a merge joins both sides, a push goes up, a pull comes down, and
 * a mistake turns the edges red for a moment. The merge is the only one that crosses the page, and it stays faint there.
 */
export type Tale = "lines" | "marks" | "graph" | "bug" | "issues" | "first" | "diff";
export type Happening = "commit" | "push" | "pull" | "merge" | "error" | "pass";
const HEARD = "ir:happening";
/** Tell the page's edges that something just happened. */
export const happen = (kind: Happening) => window.dispatchEvent(new CustomEvent(HEARD, { detail: kind }));

const GREEN = 0, RED = 1, AMBER = 2, GREY = 3;
const INK = [
  [[14, 68, 41], [0, 109, 50], [38, 166, 65], [57, 211, 83], [190, 246, 200]],
  [[58, 18, 18], [122, 28, 28], [201, 60, 55], [248, 81, 73], [255, 176, 170]],
  [[56, 38, 6], [110, 76, 14], [187, 128, 9], [226, 169, 60], [248, 218, 150]],
  [[20, 26, 22], [30, 38, 33], [46, 56, 50], [72, 86, 77], [120, 134, 125]],
] as const;
const rnd = (n: number) => { const s = Math.sin(n * 127.1 + 3.7) * 43758.5453; return s - Math.floor(s); };
const clamp = (v: number) => Math.max(0, Math.min(1, v));
/** Column 0 is the one beside the page; higher numbers go out to the screen's edge. */
type Put = (k: number, r: number, v: number, tone?: number) => void;
type Edge = { cols: number; rows: number; side: number; t: number };

/** A pull request's life, one after another: it leaves main, its checks run, and it merges or it doesn't. */
const LONG = 28;
function graph(put: Put, { cols, rows, side, t }: Edge, first: boolean) {
  const main = 1, lane = Math.min(cols - 2, 5), drift = Math.floor(t * 1.1) + side * 11, dot = (k: number, r: number, v: number, tone = GREEN) => { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) put(k + a, r + b, v, tone); };
  for (let r = -LONG; r < rows + LONG; r++) put(main, r, 1.5, GREY);
  for (let n = Math.floor(-drift / LONG) - 1; n * LONG + drift < rows + LONG; n++) {
    const top = n * LONG + drift, luck = rnd(n * 3.3 + side * 17), lost = !first && luck < 0.18, fought = first || luck < 0.6;
    if (lane <= main) { dot(main, top, 3); continue; }
    for (let r = top + 3; r <= top + 21; r++) put(lane, r, 1.8, lost ? RED : GREEN);
    for (let k = main; k <= lane; k++) { put(k, top + 22 + Math.round((lane - k) / 2) - 1, 1.8); if (!lost) put(k, top + 2 - Math.round((lane - k) / 2) + 1, 1.8); }
    dot(main, top + 25, 2.2, GREY); dot(lane, top + 18, 2.4);
    // The checks: the same commit is waiting, then red, then fixed by the next one.
    const age = (top + 12) / rows, ran = clamp(age * 6);
    dot(lane, top + 12, ran < 1 ? 1.5 + Math.sin(t * 5) : 2.8, ran < 1 ? AMBER : fought ? RED : GREEN);
    dot(lane, top + 5, 3.2, lost ? RED : GREEN);
    if (!lost) dot(main, top, 3.9);
  }
}

/** Source code from far away. `paint` says what became of each word on a line. */
function code(put: Put, { cols, rows, side, t }: Edge, speed: number, paint: (line: number, word: number, r: number) => [number, number]) {
  const down = Math.floor(t * speed);
  for (let r = 0; r < rows; r += 2) {
    const line = (r >> 1) + down, seed = line * 7.7 + side * 91; if (rnd(seed) < 0.16) continue;
    let k = Math.floor(rnd(seed + 1) * 3); const words = 1 + Math.floor(rnd(seed + 2) * 3);
    for (let w = 0; w < words && k < cols; w++) { const long = 1 + Math.floor(rnd(seed + 5 + w) * 3), [v, tone] = paint(line, w, r); for (let i = 0; i < long; i++) put(k + i, r, v, tone); k += long + 1; }
  }
}

const TALES: Record<Tale, (put: Put, e: Edge) => void> = {
  graph: (put, e) => graph(put, e, false),
  first: (put, e) => graph(put, e, true),
  /** Reading: a light goes down the file and one line stays lit. */
  lines: (put, e) => { const k = (e.t + e.side * 3.5) % 9, at = clamp(k / 4) * (e.rows + 6), hit = 2 * Math.floor(e.rows * (0.18 + rnd(Math.floor((e.t + e.side * 3.5) / 9) * 5 + e.side) * 0.3)); code(put, e, 0, (_, __, r) => [Math.abs(r - at) < 2 ? 3.4 : r < at ? 1.1 : 1.6, r < at ? GREY : GREEN]); if (at > hit) for (let c = 0; c < e.cols; c++) put(c, hit, k > 8.4 ? 1.5 : 4); },
  /** Checking: every name is looked up. About one in four isn't there, as in the answer on the page. */
  marks: (put, e) => { const k = (e.t + e.side * 2) % 11, at = clamp(k / 7) * (e.rows + 4); code(put, e, 0, (line, w, r) => { const wrong = rnd(line * 3.1 + w * 17 + e.side) < 0.25; return r > at ? [1.2, GREY] : [Math.abs(r - at) < 2 ? 4.2 : wrong ? 2.8 : 2, wrong ? RED : GREEN]; }); },
  /** One broken line in a long file, red until the day it is fixed. */
  bug: (put, e) => { const day = Math.floor((e.t + e.side * 5) / 10), k = (e.t + e.side * 5) % 10, bad = 2 * Math.floor(e.rows * (0.14 + rnd(day * 3.9 + e.side * 7) * 0.32)); code(put, e, 0, (_, __, r) => [r === bad ? 0 : 1.3, GREY]); const fixed = k > 7; for (let c = 0; c < Math.min(e.cols, 6); c++) put(c, bad, fixed ? 3.4 : 2.4 + Math.sin(e.t * 4) * 0.7, fixed ? GREEN : RED); },
  /** GitHub's own mark for an open issue, a ring with a dot. Some already have somebody on them. */
  issues: (put, e) => {
    const down = Math.floor(e.t * 0.9);
    for (let n = Math.floor(-down / 8) - 1; n * 8 + down < e.rows + 8; n++) {
      const y = n * 8 + down, x = e.cols > 6 ? Math.floor(rnd(n * 5.1 + e.side * 31) * (e.cols - 5)) + 2 : 2, taken = rnd(n * 9.7 + e.side * 13) < 0.42 && y > e.rows * 0.3;
      for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) { const far = Math.abs(a) + Math.abs(b); if ((Math.max(Math.abs(a), Math.abs(b)) === 2 && far < 4) || !far) put(x + a, y + b, taken ? 1.6 : 2.9, taken ? GREY : GREEN); }
    }
  },
  /** A diff: lines taken out in red, put in in green, and the ones around them. */
  diff: (put, e) => {
    const down = Math.floor(e.t * 0.8);
    for (let r = 0; r < e.rows; r++) { const line = r - down + 4000, hunk = Math.floor(line / 13), i = line % 13, out = 3 + Math.floor(rnd(hunk + e.side * 3) * 3), into = out + 2 + Math.floor(rnd(hunk * 2.3 + e.side) * 5); if (i === 0) continue; const tone = i < 3 || i >= into ? GREY : i < out ? RED : GREEN, long = 2 + Math.floor(rnd(line * 1.9 + e.side * 5) * (e.cols - 2)); for (let c = 0; c < long; c++) put(c, r, tone === GREY ? 0.9 : c === 0 ? 3.4 : 1.7, tone); }
  },
};

const LASTS: Record<Happening, number> = { commit: 1.1, push: 1.5, pull: 1.5, merge: 2.1, error: 1.1, pass: 1.4 };

export function Behind({ tale }: { tale: Tale }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current!, ctx = cv.getContext("2d")!, calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches, play = TALES[tale];
    let W = 0, H = 0, size = 12, cols = 0, rows = 0, edge = 0, raf = 0, last = 0, clock = 0, goal = new Float32Array(1), now = new Float32Array(1), tone = new Uint8Array(1), pace = new Float32Array(1), event: { kind: Happening; from: number } | null = null, still = 0;
    const set = (c: number, r: number, v: number, n = GREEN) => { if (c < 0 || r < 0 || c >= cols || r >= rows) return; const i = r * cols + c; if (v >= goal[i]!) { goal[i] = v; tone[i] = n; } };
    const answer = (kind: Happening, a: number) => {
      const mid = Math.floor(rows * 0.5), fade = clamp((LASTS[kind] - a) / 0.5), sides = (c: number) => Math.min(c, cols - 1 - c);
      const all = (f: (k: number, r: number, right: number) => [number, number] | null) => { for (let r = 0; r < rows; r++) for (let k = 0; k < edge; k++) for (let right = 0; right < 2; right++) { const got = f(edge - 1 - k, r, right); if (got && got[0] > 0) set(right ? cols - 1 - k : k, r, got[0] * fade, got[1]); } };
      if (kind === "push" || kind === "pull") all((k, r, right) => { const up = kind === "push", head = (up ? rows + 8 - a * rows * 1.1 : a * rows * 1.1 - 8) + (rnd(k * 3.3 + right * 9) - 0.5) * 16, tail = up ? r - head : head - r; return tail >= 0 && tail < 14 ? [4.6 * (1 - tail / 14), GREEN] : null; });
      else if (kind === "error") all((k, r) => { const x = Math.abs(((r + Math.floor(a * 5)) % 8) - 4); return [k === x || k === x + 1 ? 4 : rnd(r * 3.7 + k + Math.floor(a * 3)) > 0.8 ? 2.4 : 0, RED]; });
      else if (kind === "pass") all((k, r) => { const d = a * rows * 1.1 - r - k; return d >= 0 && d < 16 ? [4 * (1 - d / 16), GREEN] : null; });
      else if (kind === "commit") all((k, r) => { const d = Math.abs(Math.hypot(k + 0.5, r - mid) - a * 26); return d < 1.6 ? [4 - d * 1.4, GREEN] : null; });
      else {
        // Both sides send a line in, they meet, and the join travels back out.
        const reach = clamp(a / 0.55) * (cols / 2 + 1), out = (a - 0.55) * cols * 0.62;
        for (let c = 0; c < cols; c++) { const k = sides(c); if (k <= reach) set(c, mid, (out > 0 ? 2.2 : 3.8 - clamp((reach - k) / 18) * 1.6) * fade); }
        if (out > 0) for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const d = out - Math.hypot(c - cols / 2, r - mid); if (d >= 0 && d < 7 && rnd(c * 7.1 + r * 13.3) > d / 9) set(c, r, 4.6 * (1 - d / 7) * fade); }
      }
    };
    const draw = (dt: number) => {
      goal.fill(0);
      if (edge > 0) for (let side = 0; side < 2; side++) play((k, r, v, n) => { if (k >= 0 && k < edge) set(side ? cols - edge + k : edge - 1 - k, r, v, n); }, { cols: edge, rows, side, t: clock });
      if (event) { const a = clock - event.from; if (a > LASTS[event.kind]) event = null; else answer(event.kind, a); }
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height); const d = cv.width / W; ctx.scale(d, d); const gap = size * 0.14, s = size - gap * 2;
      for (let r = 0, i = 0; r < rows; r++) for (let c = 0; c < cols; c++, i++) {
        const v = now[i]! + (goal[i]! - now[i]!) * (dt ? 1 - Math.exp(-dt * pace[i]!) : 1); now[i] = v; const margin = c < edge || c >= cols - edge;
        if (v < 0.12) { if (margin && rnd(c * 5.7 + r * 3.1) > 0.45) { ctx.fillStyle = "#0b0f0c"; ctx.fillRect(c * size + gap, r * size + gap, s, s); } continue; }
        const at = Math.min(3.999, Math.max(0, v - 0.6)), n = Math.floor(at), f = at - n, p = INK[tone[i]!]![n]!, q = INK[tone[i]!]![n + 1]!, k = margin ? Math.min(1, v / 0.8) : Math.min(0.75, v / 5);
        ctx.fillStyle = `rgb(${Math.round(p[0] + (q[0] - p[0]) * f)} ${Math.round(p[1] + (q[1] - p[1]) * f)} ${Math.round(p[2] + (q[2] - p[2]) * f)} / ${k.toFixed(2)})`;
        ctx.beginPath(); ctx.roundRect(c * size + gap, r * size + gap, s, s, size * 0.17); ctx.fill();
      }
    };
    const tick = (n: number) => { raf = 0; if (document.hidden) return; if (n - last > 40) { const dt = Math.min(0.08, (n - last) / 1000); last = n; clock += dt; draw(dt); } raf = requestAnimationFrame(tick); };
    const wake = () => { if (!document.hidden && !calm && !raf) { last = performance.now(); raf = requestAnimationFrame(tick); } };
    const fit = () => {
      W = window.innerWidth; H = window.innerHeight; const d = Math.min(2, window.devicePixelRatio || 1), rail = cv.parentElement!.querySelector("main")?.getBoundingClientRect(), room = Math.max(0, rail ? rail.left : 0);
      // Whole squares only, and the last one stops just short of the page's edge.
      size = room < 40 ? 8 : 12; cv.width = W * d; cv.height = H * d; cols = Math.floor(W / size); rows = Math.ceil(H / size); edge = Math.floor((room - 3) / size);
      goal = new Float32Array(cols * rows); now = new Float32Array(cols * rows); tone = new Uint8Array(cols * rows); pace = Float32Array.from(now, () => 5 + Math.random() * 11); clock = Math.max(clock, 6); draw(0);
    };
    const hear = (e: Event) => { const kind = (e as CustomEvent<Happening>).detail; if (calm) { if (kind !== "error" && kind !== "merge") return; event = { kind, from: clock - 0.3 }; draw(0); window.clearTimeout(still); still = window.setTimeout(() => { event = null; draw(0); }, 900); return; } event = { kind, from: clock }; };
    fit(); wake(); window.addEventListener("resize", fit); window.addEventListener(HEARD, hear); document.addEventListener("visibilitychange", wake);
    return () => { cancelAnimationFrame(raf); window.clearTimeout(still); window.removeEventListener("resize", fit); window.removeEventListener(HEARD, hear); document.removeEventListener("visibilitychange", wake); };
  }, [tale]);
  return <canvas ref={ref} className="behind" aria-hidden="true" />;
}
