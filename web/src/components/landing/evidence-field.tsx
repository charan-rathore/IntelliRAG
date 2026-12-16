import { useEffect, useRef, type RefObject } from "react";
import { flight } from "@/lib/motion/curves";
import { frameAt, layoutPassages, staticFrame, type Clear, type Frame, type Passage } from "@/lib/motion/evidence-field";

/**
 * Draws lib/motion/evidence-field.ts on a canvas behind the hero: passages,
 * the query sweep, the gate's highlighter and the threads that carry each
 * citation into the question box (`target`).
 *
 * Cost: one 2D canvas, a few hundred 2px rectangles, capped at 30 fps, DPR at
 * most 2. It stops when the hero is off screen or the tab is hidden, and under
 * prefers-reduced-motion it draws one still frame and never animates. Colours
 * come from CSS custom properties so it follows the light and dark themes.
 */
export function EvidenceField({
  target,
  clear,
  seed = 7,
  className,
}: {
  target: RefObject<HTMLElement | null>;
  clear: Clear;
  seed?: number;
  className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reduce = motion.matches;
    let lines: Passage[] = [];
    let w = 0;
    let h = 0;
    let ends = { left: { x: 0, y: 0 }, right: { x: 0, y: 0 } };
    let raf = 0;
    let last = 0;
    let visible = true;
    let colors = read();

    function read() {
      const cs = getComputedStyle(canvas!);
      const v = (name: string, fallback: string) => cs.getPropertyValue(name).trim() || fallback;
      return { line: v("--dot", "rgba(255,255,255,.2)"), lit: v("--dot-fg", "rgba(237,237,240,.9)"), acc: v("--acc", "#f3e15a") };
    }

    function measure() {
      const rect = canvas!.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = rect.width;
      h = rect.height;
      canvas!.width = Math.round(w * dpr);
      canvas!.height = Math.round(h * dpr);
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      lines = layoutPassages(w, h, seed, clear);
      const box = target.current?.getBoundingClientRect();
      if (box) {
        const y = box.top + box.height / 2 - rect.top;
        ends = { left: { x: box.left - rect.left - 12, y }, right: { x: box.right - rect.left + 12, y } };
      }
      colors = read();
    }

    function paint(f: Frame) {
      ctx!.clearRect(0, 0, w, h);
      const marked = new Set(f.marks.map((m) => m.index));
      for (let i = 0; i < lines.length; i++) {
        const l = lines[i]!;
        if (marked.has(i)) continue;
        ctx!.globalAlpha = l.alpha * 0.8;
        ctx!.fillStyle = colors.line;
        ctx!.fillRect(l.x, l.y, l.len, 2);
        const b = f.lit.get(i);
        if (b) {
          ctx!.globalAlpha = b;
          ctx!.fillStyle = colors.lit;
          ctx!.fillRect(l.x, l.y - 0.5, l.len, 3);
        }
      }
      for (const m of f.marks) {
        const l = lines[m.index]!;
        ctx!.globalAlpha = 0.9 * m.alpha;
        ctx!.fillStyle = colors.acc;
        ctx!.fillRect(l.x - 2, l.y - 3, (l.len + 4) * m.progress, 8);
        ctx!.globalAlpha = Math.max(0.35, m.alpha);
        ctx!.fillStyle = colors.lit;
        ctx!.fillRect(l.x, l.y, l.len, 2);
      }
      ctx!.strokeStyle = colors.acc;
      ctx!.fillStyle = colors.acc;
      ctx!.lineWidth = 1.25;
      for (const th of f.threads) {
        if (th.progress <= 0) continue;
        ctx!.globalAlpha = 0.55 * th.alpha;
        ctx!.beginPath();
        const steps = 28;
        for (let s = 0; s <= steps; s++) {
          const p = flight(th.from, th.to, th.out, th.inn, (s / steps) * th.progress);
          if (s === 0) ctx!.moveTo(p.x, p.y);
          else ctx!.lineTo(p.x, p.y);
        }
        ctx!.stroke();
        const head = flight(th.from, th.to, th.out, th.inn, th.progress);
        ctx!.globalAlpha = th.alpha;
        ctx!.beginPath();
        ctx!.arc(head.x, head.y, 2.5, 0, Math.PI * 2);
        ctx!.fill();
      }
      ctx!.globalAlpha = 1;
    }

    function tick(now: number) {
      raf = 0;
      if (!visible || document.hidden || reduce) return;
      if (now - last >= 33) {
        last = now;
        paint(frameAt(lines, now / 1000, ends));
      }
      raf = requestAnimationFrame(tick);
    }

    function start() {
      if (reduce) paint(staticFrame(lines));
      else if (!raf) raf = requestAnimationFrame(tick);
    }

    measure();
    start();
    const ro = new ResizeObserver(() => {
      measure();
      if (reduce) paint(staticFrame(lines));
    });
    ro.observe(canvas);
    if (target.current) ro.observe(target.current);
    const io = new IntersectionObserver(([entry]) => {
      visible = Boolean(entry?.isIntersecting);
      if (visible) start();
    });
    io.observe(canvas);
    const onVisibility = () => !document.hidden && start();
    document.addEventListener("visibilitychange", onVisibility);
    const scheme = window.matchMedia("(prefers-color-scheme: light)");
    const onScheme = () => {
      colors = read();
      if (reduce) paint(staticFrame(lines));
    };
    const onMotion = () => {
      reduce = motion.matches;
      start();
    };
    scheme.addEventListener("change", onScheme);
    motion.addEventListener("change", onMotion);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      scheme.removeEventListener("change", onScheme);
      motion.removeEventListener("change", onMotion);
    };
  }, [target, seed, clear.x, clear.y, clear.rx, clear.ry]); // eslint-disable-line react-hooks/exhaustive-deps

  return <canvas ref={ref} className={className} aria-hidden="true" />;
}
