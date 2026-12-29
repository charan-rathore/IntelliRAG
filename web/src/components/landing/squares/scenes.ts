import { TRAIL } from "../issue-data";
import { HERO_RUNS } from "../hero-data";
import type { Scene, Sheet } from "./cells";

const clamp = (v: number) => Math.max(0, Math.min(1, v));
const rnd = (n: number) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };
const noise = (x: number, y: number) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g), h = (a: number, b: number) => rnd(a * 1.7 + b * 57.3 + 11); return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v; };
/** A contribution graph with weather in it: whole levels, week by week, thinning out to nothing where the words are. */
export const field = (from: number): Scene => (s, t) => {
  for (let c = 0; c < s.cols; c++) for (let r = 0; r < s.rows; r++) {
    const side = Math.abs(c / s.cols - 0.5) * 2, depth = clamp((r / s.rows - from + Math.pow(side, 7) * from) / 0.5);
    if (rnd(c * 13.7 + r * 71.3) > depth * 1.9) { s.set(c, r, -1); continue; }
    const wave = noise(c * 0.11 + t * 0.22, r * 0.17 - t * 0.04), day = rnd(c * 3.1 + r * 91.7 + Math.floor(t * 0.4 + rnd(c + r * 9.1)) * 5.3);
    s.set(c, r, wave * 1.25 + day * 0.75 > 1.02 + (1 - depth) * 0.35 ? 1 + Math.floor(day * wave * 5.2) : 0);
  }
};

const run = (n: number) => HERO_RUNS[n]!;
/** The middle of a sheet, for a picture w by h. */
const mid = (s: Sheet, w: number, h: number) => [Math.floor((s.cols - w) / 2), Math.floor((s.rows - h) / 2)] as const;
/** A page of text: one row of squares a line, the same page every time. */
function page(s: Sheet, x: number, y: number, w: number, lines: number, level: (i: number) => number, seed = 1) {
  for (let i = 0; i < lines; i++) { const r = rnd(i * 7.3 + seed); if (r < 0.14) continue; const head = r > 0.9; s.fill(x, y + i * 2, Math.max(3, Math.floor(w * (head ? 0.35 : 0.5 + rnd(i * 3.7 + seed) * 0.5))), 1, level(i)); }
}

/** Whole words only: a question too long for its box ends in dots, not halfway through a word. */
const fits = (q: string, n: number) => (q.length <= n ? q : `${q.slice(0, n - 2).replace(/\s+\S*$/, "")}…`);
/** Ask: the question is typed, the page is read top to bottom, one line stays lit. */
export const ask: Scene = (s, t) => {
  const W = Math.min(46, s.cols - 6), n = Math.floor((s.rows - 13) / 2), [x, y] = mid(s, W, n * 2 + 8), k = t % 8, q = run(0).question, hit = Math.floor(n * 0.62), at = clamp((k - 1.7) / 1.5) * (n + 2);
  s.frame(x, y, W, 5, 2.4); s.say(x + 3, y + 2, fits(q, W - 6), "fg", clamp(k / 1.4));
  page(s, x + 1, y + 8, W - 2, n, (i) => k > 3.2 ? (i === hit ? 4.2 : 0.85) : Math.abs(i - at) < 1.2 ? 3.4 : i < at ? 0.9 : 1.6, 4);
  if (k > 3.2) { s.fill(x + 1, y + 8 + hit * 2, W - 2, 1, 4.2); s.say(x + W - 10, y + 8 + hit * 2 - 2, "line 353", "hit", clamp((k - 3.4) / 0.5)); }
};
/** Free: the issues that look open, and the ones left once those with a fix waiting drop out. Counts from eval/issue-finder. */
export const LOOKED = 72, TAKEN = 30;
export const free: Scene = (s, t) => {
  const k = t % 8, per = Math.min(12, Math.floor((s.cols - 3) / 4)), rows = Math.ceil(LOOKED / per), [x, y] = mid(s, per * 4 - 1, rows * 3 + 5), cut = clamp((k - 1.6) / 2.2);
  const order = Array.from({ length: LOOKED }, (_, i) => i).sort((a, b) => rnd(a * 5.3) - rnd(b * 5.3)), gone = new Set(order.slice(0, Math.round(cut * TAKEN)));
  for (let i = 0; i < LOOKED; i++) s.fill(x + (i % per) * 4, y + 3 + Math.floor(i / per) * 3, 3, 2, gone.has(i) ? 0.3 : k > 4.2 ? 3.2 + rnd(i) * 1.2 : 1.8);
  s.say(x, y, `${LOOKED} issues look free`, "fg", clamp(k / 0.8));
  if (k > 1.6) s.say(x, y + rows * 3 + 4, k > 4.2 ? `${LOOKED - TAKEN} really are` : `${gone.size} have a fix waiting`, k > 4.2 ? "hit" : "dim", k > 4.2 ? clamp((k - 4.2) / 0.5) : 1);
};
/** Trace: a repo's files as blocks, narrowed to the one the merged fix changed. */
export const trace: Scene = (s, t) => {
  const k = t % 8, total = TRAIL.filesSearched, W = Math.min(45, s.cols - 6), per = Math.floor((W + 1) / 3), rows = Math.min(Math.ceil(total / per), Math.floor((s.rows - 9) / 3)), n = Math.min(total, per * rows), [x, y] = mid(s, per * 3 - 1, rows * 3 + 6), pick = Math.floor(per * (Math.floor(rows / 2) + 0.36)), cut = clamp((k - 1.4) / 2);
  s.say(x, y, "tmpdir creation fails", "fg", clamp(k / 0.9));
  for (let i = 0; i < n; i++) { const gone = rnd(i * 9.1) < cut * 1.05; s.fill(x + (i % per) * 3, y + 3 + Math.floor(i / per) * 3, 2, 2, i === pick ? (k > 3.5 ? 4.6 : 1.5 + rnd(i) * 1.6) : gone ? 0.35 : 1 + rnd(i) * 1.8 + (rnd(i + Math.floor(t * 5)) > 0.94 ? 1.4 : 0)); }
  const px = x + (pick % per) * 3, py = y + 3 + Math.floor(pick / per) * 3;
  if (k > 3.7) s.frame(px - 2, py - 2, 6, 6, 3.2);
  s.say(x, y + rows * 3 + 4, k > 3.7 ? TRAIL.leads[0]!.path : `${total} files`, k > 3.7 ? "hit" : "dim", k > 3.7 ? clamp((k - 3.7) / 0.5) : 1);
};
/** Fix: a branch leaves main, the test goes red to green, and it merges. */
export const ship: Scene = (s, t) => {
  const k = t % 8, W = Math.min(46, s.cols - 6), [x, y] = mid(s, W, 20), main = y + 15, side = y + 6, go = clamp(k / 4.6), at = go * W;
  const dot = (c: number, r: number, v: number) => { s.fill(x + c - 1, r - 1, 3, 3, v); };
  for (let c = 0; c < W; c++) s.set(x + c, main, c < at ? 2 : 0.8);
  const a = Math.floor(W * 0.1), b = Math.floor(W * 0.9), slope = main - side;
  for (let c = a; c <= b; c++) { const up = c < a + slope ? main - (c - a) : c > b - slope ? main - (b - c) : side; if (c < at) s.set(x + c, up, 3.4); }
  [0.02, 0.1, 0.9].forEach((p) => { const c = Math.floor(W * p); if (c <= at) dot(c, main, p === 0.9 ? 4.4 : 2.6); });
  const c1 = a + slope + 2, c2 = b - slope - 2;
  if (at > c1) { dot(c1, side, 1.6); s.say(x + c1 - 2, side + 4, "test fails", "dim", clamp((at - c1) / 4)); }
  if (at > c2) { dot(c2, side, 4.4); s.say(x + c2 - 3, side - 4, "passes", "hit", clamp((at - c2) / 4)); }
  if (at >= b) s.say(x + b - 6, main + 4, "merged", "hit", clamp((at - b) / 4));
};
/** The words for a number, drawn big. */
export const figure = (value: number): Scene => (s, t) => {
  const up = Math.round(value * (1 - Math.pow(1 - clamp(t / 1.3), 3))), tall = Math.min(15, s.rows - 8), text = `${up}%`;
  s.big(text, 0, 1, tall, (c, r) => 2.5 + noise(c * 0.22 + t * 0.7, r * 0.25 - t * 0.3) * 2.3);
  const w = s.cols, y = tall + 4; for (let c = 0; c < w; c++) s.fill(c, y, 1, 2, (c / w) * 100 < up ? 3.3 : 0);
};
/** The mark: brackets open, a passage is read, one line stays lit. The contributions around it are what it's reading. */
export const mark: Scene = (s, t) => {
  const k = t % 9, h = Math.min(17, s.rows - 4), w = Math.floor(h * 1.25), open = 1 - Math.pow(1 - clamp(k / 0.9), 3), y = Math.floor((s.rows - h) / 2), cx = s.cols > 60 ? Math.floor(s.cols * 0.76) : Math.floor(s.cols / 2), gap = Math.round((w / 2) * (0.35 + 0.65 * open));
  for (let r = 0; r < s.rows; r++) for (let c = 0; c < s.cols; c++) {
    const inside = Math.abs(c - cx) <= gap + 2 && r >= y - 1 && r <= y + h, near = clamp(1 - Math.hypot((c - cx) / (s.cols * 0.42), (r - s.rows / 2) / (s.rows * 0.9))), day = rnd(c * 3.1 + r * 91.7 + Math.floor(t * 0.5 + rnd(c + r * 9.1)) * 5.3);
    s.set(c, r, inside ? -1 : rnd(c * 13.7 + r * 71.3) > near * 2.4 ? -1 : day * noise(c * 0.14 + t * 0.2, r * 0.2) > 0.42 ? 1 + day * 1.2 : 0);
  }
  for (const side of [-1, 1]) { for (let r = 0; r < h; r++) s.set(cx + side * gap, y + r, 4.3); for (let i = 1; i < 4; i++) { s.set(cx + side * (gap - i), y, 4.3); s.set(cx + side * (gap - i), y + h - 1, 4.3); } }
  const lines = [0.7, 1, 0.55, 0.85, 0.65], from = cx - gap + 4, wide = gap * 2 - 7;
  lines.forEach((p, i) => { const show = clamp((k - 0.8 - i * 0.18) / 0.35), hit = i === 1 && k > 2.6; s.fill(from, y + 3 + i * Math.floor((h - 5) / 4.4), Math.round(wide * p * (hit ? clamp((k - 2.6) / 0.7) : show)), 1, hit ? 4.9 : 1.2); if (hit) s.fill(from + Math.round(wide * clamp((k - 2.6) / 0.7)), y + 3 + i * Math.floor((h - 5) / 4.4), Math.round(wide * (1 - clamp((k - 2.6) / 0.7))), 1, 1.2); });
};
