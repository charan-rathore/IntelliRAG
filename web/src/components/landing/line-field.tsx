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

/**
 * The page's one pattern, and the product in a picture: every dash is a word of
 * the file being searched. It's read from top to bottom while you wait, and the
 * line that answers is the only thing on the page that turns yellow. Ask another
 * repo and it becomes that repo's file. Decorative to a screen reader; the same
 * line is in the panel, as text.
 *
 * One canvas at 30 frames a second, only while on screen, and still with
 * reduced motion.
 */
export function LineField({ text, hits, stage }: { text: string | null; hits: number[]; stage: AskStage }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const live = useRef({ lines: [] as Line[], hits, stage, at: 0, from: 0 });
  useEffect(() => { live.current.lines = text ? shape(text) : []; }, [text]);
  const key = hits.join();
  useEffect(() => { Object.assign(live.current, { hits: key ? key.split(",").map(Number) : [], stage, at: performance.now() }); }, [key, stage]);

  useEffect(() => {
    const cv = ref.current!, ctx = cv.getContext("2d");
    if (!ctx) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0, h = 0, raf = 0, seen = false, last = 0;
    const size = () => {
      const b = cv.getBoundingClientRect(), d = Math.min(2, window.devicePixelRatio || 1);
      w = b.width; h = b.height; cv.width = w * d; cv.height = h * d; ctx.setTransform(d, 0, 0, d, 0, 0);
    };
    const draw = (now: number) => {
      ctx.clearRect(0, 0, w, h);
      const { lines, hits: on, stage: st, at } = live.current;
      if (!lines.length) return;
      const rows = Math.floor(h / ROW), cols = Math.ceil(w / COL) + 1, since = now - at;
      // The answer always sits in the first column, a little above the middle.
      if (on.length && st === "found") live.current.from = on[0]! - 1 - Math.round(rows * 0.42);
      const from = live.current.from;
      const sweep = st === "reading" ? ((since / 700) % 1) * (rows + 30) - 15 : ((now / 13000) % 1) * (rows + 60) - 30;
      for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
        const n = (((from + c * rows + r) % lines.length) + lines.length) % lines.length, line = lines[n]!;
        if (!line.words.length) continue;
        const hit = st === "found" && c === 0 && on.includes(n + 1), y = r * ROW;
        let x = c * COL + 22 + line.indent * CH * 2;
        const max = c * COL + 22 + TEXT;
        if (hit) {
          const t = still ? 1 : Math.min(1, Math.max(0, since - 120) / 620), e = 1 - (1 - t) ** 3;
          ctx.fillStyle = "rgba(243,225,90,0.16)"; ctx.fillRect(c * COL + 14, y - 3, (TEXT + 16) * e, DASH + 6);
          ctx.globalAlpha = 1; ctx.fillStyle = "#f3e15a";
        } else {
          const near = still ? 0 : Math.exp(-(((r - sweep) / (st === "reading" ? 5 : 11)) ** 2));
          ctx.globalAlpha = (line.head ? 0.3 : 0.13) + near * (st === "reading" ? 0.55 : 0.16);
          ctx.fillStyle = "#fff";
        }
        for (const len of line.words) {
          const px = len * CH;
          if (x + px > max) break;
          ctx.fillRect(x, y, px, DASH); x += px + 4;
        }
        ctx.globalAlpha = 1;
      }
    };
    const loop = (now: number) => { if (now - last > 33) { last = now; draw(now); } if (seen && !still) raf = requestAnimationFrame(loop); };
    const ro = new ResizeObserver(() => { size(); draw(performance.now()); }); ro.observe(cv);
    const io = new IntersectionObserver(([e]) => { seen = e!.isIntersecting; cancelAnimationFrame(raf); if (seen) raf = requestAnimationFrame(loop); }); io.observe(cv);
    const again = still ? window.setInterval(() => draw(performance.now()), 400) : 0;
    return () => { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); window.clearInterval(again); };
  }, []);
  return <canvas ref={ref} className="lf" aria-hidden="true" />;
}
