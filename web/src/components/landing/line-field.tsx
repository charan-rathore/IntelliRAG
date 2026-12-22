import { useEffect, useRef } from "react";

const PITCH = 17, THICK = 6;

/**
 * The page's texture: a wall of text seen from too far away to read. A slow
 * wave of light rolls over the words, and every so often one line is the one
 * you were looking for, and gets highlighted. Move the mouse and the words
 * under it wake up. It thins out towards `clear`, so copy stays readable.
 *
 * Canvas, about 2,000 rounded rects at up to 30 frames a second, only while on
 * screen. With reduced motion it's drawn once.
 */
export function LineField({ clear = 0.62, seed = 1 }: { clear?: number; seed?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current!, ctx = cv.getContext("2d");
    if (!ctx) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    const rand = (a: number, b: number) => { const x = Math.sin(a * 127.1 + b * 311.7 + seed * 74.7) * 43758.5453; return x - Math.floor(x); };
    type Word = { x: number; y: number; w: number; row: number; a: number };
    let words: Word[] = [], w = 0, h = 0, raf = 0, last = 0, visible = false;
    let ink = "#fff", acc = "#f3e15a";
    const hand = { x: -999, y: -999 };
    // Three lines at a time are "found", each on its own clock.
    const found = [0, 1, 2].map((i) => ({ row: -1, from: 0, to: 0, at: -9999 + i * 1500 }));

    const layout = () => {
      const box = cv.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w = box.width; h = box.height;
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const css = getComputedStyle(cv);
      ink = css.getPropertyValue("--field-ink").trim() || ink;
      acc = css.getPropertyValue("--field-acc").trim() || acc;
      words = [];
      for (let row = 0; row * PITCH < h; row++) {
        const y = row * PITCH + 6;
        if (rand(row, 3) < 0.1) continue; // a blank line between paragraphs
        for (let x = -rand(row, 1) * 40, k = 0; x < w; k++) {
          const len = 10 + rand(row, k + 9) * 46;
          const dx = (x + len / 2 - w / 2) / (w / 2), dy = (y - h * 0.46) / (h * 0.62);
          const d = Math.sqrt(dx * dx * 1.05 + dy * dy * 0.55);
          const a = Math.min(1, Math.max(0, (d - clear) / 0.34)) * Math.min(1, (h - y) / 120);
          if (a > 0.02) words.push({ x, y, w: len, row, a });
          x += len + 8;
        }
      }
    };
    const draw = (t: number) => {
      ctx.clearRect(0, 0, w, h);
      for (const f of found) {
        if (t - f.at < 5200) continue;
        const side = Math.random() < 0.5, pool = words.filter((q) => q.a > 0.55 && (side ? q.x < w / 2 : q.x > w / 2));
        const pick = pool[Math.floor(Math.random() * pool.length)];
        if (!pick) continue;
        Object.assign(f, { row: pick.row, from: pick.x - 1, to: pick.x + 150 + Math.random() * 130, at: t });
      }
      for (const q of words) {
        const cx = q.x + q.w / 2;
        const wave = Math.sin(cx * 0.0062 + t * 0.00042 + seed) + Math.sin(q.y * 0.0125 - t * 0.0005) + Math.sin((cx + q.y) * 0.0042 + t * 0.0003);
        let a = 0.05 + 0.2 * Math.max(0, wave / 3) ** 1.4 + 0.02 * wave;
        const m = Math.hypot(cx - hand.x, q.y - hand.y);
        if (m < 150) a += 0.5 * (1 - m / 150) ** 2;
        let hit = 0;
        for (const f of found) if (f.row === q.row && cx > f.from && cx < f.to) {
          const u = (t - f.at) / 1000, reach = f.from + (f.to - f.from) * Math.min(1, u / 0.55);
          if (cx < reach) hit = Math.min(1, Math.max(0, (4.6 - u) / 0.8));
        }
        ctx.globalAlpha = Math.max(0.02, (hit ? Math.max(a, 0.95 * hit) : a)) * q.a;
        ctx.fillStyle = hit > 0.05 ? acc : ink;
        ctx.beginPath(); ctx.roundRect(q.x, q.y, q.w, THICK, 2); ctx.fill();
      }
    };
    const loop = (t: number) => {
      raf = visible ? requestAnimationFrame(loop) : 0;
      if (t - last < 32) return;
      last = t; draw(t);
    };
    const start = () => { if (still.matches) draw(5000); else if (visible && !raf) raf = requestAnimationFrame(loop); };
    const move = (e: PointerEvent) => { const b = cv.getBoundingClientRect(); hand.x = e.clientX - b.left; hand.y = e.clientY - b.top; };
    layout(); start();
    const ro = new ResizeObserver(() => { layout(); if (still.matches) draw(5000); });
    ro.observe(cv);
    const io = new IntersectionObserver(([e]) => { visible = !!e?.isIntersecting; start(); });
    io.observe(cv);
    window.addEventListener("pointermove", move, { passive: true });
    return () => { visible = false; cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); window.removeEventListener("pointermove", move); };
  }, [clear, seed]);
  return <canvas ref={ref} className="lf" aria-hidden="true" />;
}
