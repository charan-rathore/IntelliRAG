import { useEffect, useRef } from "react";
import type { AskStage } from "./hero";

type Line = { words: number[]; indent: number; head: boolean };
const COL = 226, TEXT = 186, ROW = 9, DASH = 3, CH = 1.95;

/** A file as you'd see it from across the room: one dash per word. */
const shape = (text: string): Line[] => text.split("\n").map((l) => ({
  indent: Math.min(6, l.length - l.trimStart().length),
  head: /^#{1,6} /.test(l),
  words: (l.trim().match(/\S+/g) ?? []).map((w) => Math.min(w.length, 18)),
}));

const CELL = 16;
type Room = { cols: number; free: Float32Array };

/**
 * How much room there is around the content, for every 16px of the page: 0 on a
 * word or a card, 1 where nothing is near. Measured from the page itself, so
 * the file flows around whatever is there, at any width.
 */
function roomIn(page: HTMLElement): Room {
  const cols = Math.ceil(page.clientWidth / CELL) + 1, rows = Math.ceil(page.scrollHeight / CELL) + 1;
  const near = new Float32Array(cols * rows).fill(99), top = page.getBoundingClientRect().top;
  const block = (r: DOMRect) => {
    if (r.width < 2 || r.height < 2) return;
    const x1 = Math.min(cols - 1, Math.floor(r.right / CELL)), y1 = Math.min(rows - 1, Math.floor((r.bottom - top) / CELL));
    for (let y = Math.max(0, Math.floor((r.top - top) / CELL)); y <= y1; y++) near.fill(0, y * cols + Math.max(0, Math.floor(r.left / CELL)), y * cols + x1 + 1);
  };
  const text = document.createRange();
  for (const e of page.querySelectorAll<HTMLElement>("*")) {
    // Folded-away rows still have a size, so ask whether it can be seen.
    if (e.classList.contains("lf") || !e.checkVisibility() || e.closest(".lp-nav-wrap")) continue;
    const c = getComputedStyle(e);
    const seen = !/^(?:transparent|rgba\(0, 0, 0, 0\)|rgb\(0, 0, 0\))$/.test(c.backgroundColor);
    // A card, a picture or a row you can press. A section with only a rule above it is not in the way.
    if ((seen && e.clientHeight < 1400) || (c.borderTopWidth !== "0px" && c.borderBottomWidth !== "0px") || /^(?:canvas|svg|img|input|summary)$/i.test(e.tagName)) block(e.getBoundingClientRect());
    else if ([...e.childNodes].some((n) => n.nodeType === 3 && n.nodeValue!.trim())) { text.selectNodeContents(e); for (const r of text.getClientRects()) block(r); }
  }
  // Distance to the nearest content, in cells: one pass down, one pass up.
  const D = Math.SQRT2, at = (x: number, y: number) => (x < 0 || y < 0 || x >= cols || y >= rows ? 99 : near[y * cols + x]!);
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) near[y * cols + x] = Math.min(at(x, y), at(x - 1, y) + 1, at(x, y - 1) + 1, at(x - 1, y - 1) + D, at(x + 1, y - 1) + D);
  for (let y = rows - 1; y >= 0; y--) for (let x = cols - 1; x >= 0; x--) near[y * cols + x] = Math.min(at(x, y), at(x + 1, y) + 1, at(x, y + 1) + 1, at(x + 1, y + 1) + D, at(x - 1, y + 1) + D);
  return { cols, free: near.map((d) => { const t = Math.min(1, Math.max(0, (d - 1) / 5)); return t * t * (3 - 2 * t); }) };
}

/**
 * The page's one pattern, and the product in a picture: every dash is a word of
 * the file being searched. It runs behind the whole page. Scrolling reads on
 * through the file, its lines part around every heading and card, and the ones
 * under your pointer light up. The line that answers is the only one that turns
 * yellow. Ask another repo and it becomes that repo's file. Decorative to a
 * screen reader; the same line is in the panel, as text.
 *
 * One canvas at 30 frames a second, and still with reduced motion.
 */
export function LineField({ text, hits, stage }: { text: string | null; hits: number[]; stage: AskStage }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const live = useRef({ lines: [] as Line[], hits, stage, at: 0, from: 0 });
  useEffect(() => { live.current.lines = text ? shape(text) : []; }, [text]);
  const key = hits.join();
  useEffect(() => { Object.assign(live.current, { hits: key ? key.split(",").map(Number) : [], stage, at: performance.now() }); }, [key, stage]);

  useEffect(() => {
    const cv = ref.current!, ctx = cv.getContext("2d"), page = cv.closest<HTMLElement>(".lp");
    if (!ctx || !page) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0, h = 0, raf = 0, last = 0, room: Room | null = null, wait = 0, pace = 0, was = window.scrollY;
    const pointer = { x: -999, y: -999 };
    const size = () => {
      const d = Math.min(2, window.devicePixelRatio || 1);
      w = cv.clientWidth; h = cv.clientHeight; cv.width = w * d; cv.height = h * d; ctx.setTransform(d, 0, 0, d, 0, 0);
    };
    const measure = () => { window.clearTimeout(wait); wait = window.setTimeout(() => { room = roomIn(page); if (still) draw(performance.now()); }, 120); };
    const draw = (now: number) => {
      ctx.clearRect(0, 0, w, h);
      const { lines, hits: on, stage: st, at } = live.current;
      if (!lines.length || !room) return;
      const scroll = window.scrollY, rows = Math.ceil(h / ROW) + 1, cols = Math.ceil(w / COL) + 1, since = now - at;
      pace += (Math.min(1, Math.abs(scroll - was) / 60) - pace) * 0.15; was = scroll;
      // The answer always sits in the first column, a little above the middle of the first screen.
      if (on.length && st === "found") live.current.from = on[0]! - 1 - Math.round((h / ROW) * 0.42);
      const first = Math.floor(scroll / ROW), sweep = st === "reading" ? ((since / 700) % 1) * (rows + 30) - 15 : ((now / 11000) % 1) * (rows + 60) - 30;
      for (let r = 0; r < rows; r++) {
        const row = first + r, y = row * ROW - scroll, map = Math.min(room.free.length / room.cols - 1, Math.floor((y + scroll) / CELL)) * room.cols;
        const near = still ? 0 : Math.exp(-(((r - sweep) / (st === "reading" ? 5 : 12)) ** 2)), py = (y - pointer.y) / 90;
        for (let c = 0; c < cols; c++) {
          const n = (((live.current.from + c * 97 + row) % lines.length) + lines.length) % lines.length, line = lines[n]!;
          if (!line.words.length) continue;
          const left = c * COL + 22, hit = st === "found" && c === 0 && on.includes(live.current.from + row + 1);
          let x = left + line.indent * CH * 2;
          if (hit) {
            const t = still ? 1 : Math.min(1, Math.max(0, since - 120) / 620), e = 1 - (1 - t) ** 3;
            ctx.globalAlpha = room.free[map + 6] ?? 1; ctx.fillStyle = "rgba(243,225,90,0.16)"; ctx.fillRect(left - 8, y - 3, (TEXT + 16) * e, DASH + 6);
          }
          ctx.fillStyle = hit ? "#f3e15a" : "#fff";
          const tone = (line.head ? 0.34 : 0.15) + near * (st === "reading" ? 0.5 : 0.2) + pace * 0.12;
          for (const len of line.words) {
            const px = len * CH;
            if (x + px > left + TEXT) break;
            const free = room.free[map + Math.floor((x + px / 2) / CELL)] ?? 0;
            if (free > 0.02) {
              const hand = still ? 0 : Math.exp(-(((x + px / 2 - pointer.x) / 130) ** 2) - py * py) * 0.5;
              ctx.globalAlpha = hit ? free : free * Math.min(0.9, tone + hand); ctx.fillRect(x, y, px, DASH);
            }
            x += px + 4;
          }
        }
      }
      ctx.globalAlpha = 1;
    };
    const loop = (now: number) => { if (now - last > 32) { last = now; draw(now); } raf = requestAnimationFrame(loop); };
    const move = (e: PointerEvent) => { pointer.x = e.clientX; pointer.y = e.clientY; };
    const onScroll = () => draw(performance.now());
    size(); measure();
    const ro = new ResizeObserver(() => { if (cv.clientWidth !== w || cv.clientHeight !== h) size(); measure(); }); ro.observe(page); ro.observe(cv);
    void document.fonts?.ready.then(measure);
    window.addEventListener("pointermove", move, { passive: true });
    const again = still ? window.setInterval(onScroll, 400) : 0;
    if (still) window.addEventListener("scroll", onScroll, { passive: true }); else raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); window.clearTimeout(wait); window.clearInterval(again); window.removeEventListener("pointermove", move); window.removeEventListener("scroll", onScroll); };
  }, []);
  return <canvas ref={ref} className="lf" aria-hidden="true" />;
}
