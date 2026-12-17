import { useEffect, useRef, type RefObject } from "react";
import { flight } from "@/lib/motion/curves";
import { frameAt, layoutPassages, staticFrame, type Clear, type Frame, type Passage } from "@/lib/motion/evidence-field";
import { README_LINES } from "./readme-lines";

/**
 * Draws lib/motion/evidence-field.ts on a canvas behind the hero. The page
 * is set in the real p-queue README, the document the public demo answers
 * from: the query sweeps it, candidate lines light up, the gate highlights
 * one to three, and a thread carries each citation into the question box.
 *
 * Cost: the text is drawn once into an offscreen layer; each frame blits it
 * and redraws only the dozen lines that are lit or highlighted. Capped at
 * 30 fps, DPR at most 2. It stops when the hero is off screen or the tab is hidden, and under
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
    let layer: HTMLCanvasElement | null = null;
    let dprNow = 1;

    function read() {
      const cs = getComputedStyle(canvas!);
      const v = (name: string, fallback: string) => cs.getPropertyValue(name).trim() || fallback;
      return {
        line: v("--dot", "rgba(255,255,255,.2)"),
        lit: v("--dot-fg", "rgba(237,237,240,.9)"),
        acc: v("--acc", "#f3e15a"),
        ink: v("--acc-ink", "#0a0a0b"),
        font: `400 11px ${v("--mono", "ui-monospace, monospace")}`,
      };
    }

    function measure() {
      const rect = canvas!.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = rect.width;
      h = rect.height;
      canvas!.width = Math.round(w * dpr);
      canvas!.height = Math.round(h * dpr);
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      dprNow = dpr;
      lines = layoutPassages(w, h, seed, clear);
      const box = target.current?.getBoundingClientRect();
      if (box) {
        const y = box.top + box.height / 2 - rect.top;
        ends = { left: { x: box.left - rect.left - 12, y }, right: { x: box.right - rect.left + 12, y } };
      }
      colors = read();
      layer = null;
    }

    const textOf = (l: Passage) => README_LINES[l.line % README_LINES.length]!;

    /** One line of README text, clipped to its slot (cut where the headline's clear zone begins). */
    function text(c: CanvasRenderingContext2D, l: Passage, color: string, alpha: number) {
      c.save();
      c.beginPath();
      c.rect(l.x, l.y - 10, l.len, 14);
      c.clip();
      c.globalAlpha = alpha;
      c.fillStyle = color;
      c.fillText(textOf(l), l.x, l.y);
      c.restore();
    }

    /** The resting page, drawn once per size or theme. */
    function base() {
      if (layer) return layer;
      layer = document.createElement("canvas");
      layer.width = canvas!.width;
      layer.height = canvas!.height;
      const c = layer.getContext("2d")!;
      c.setTransform(dprNow, 0, 0, dprNow, 0, 0);
      c.font = colors.font;
      c.textBaseline = "alphabetic";
      for (const l of lines) text(c, l, colors.line, Math.min(1, l.alpha * 1.6));
      return layer;
    }

    function paint(f: Frame) {
      ctx!.setTransform(1, 0, 0, 1, 0, 0);
      ctx!.clearRect(0, 0, canvas!.width, canvas!.height);
      ctx!.drawImage(base(), 0, 0);
      ctx!.setTransform(dprNow, 0, 0, dprNow, 0, 0);
      ctx!.font = colors.font;
      // The query's sweep: a thin rule with a soft falloff, only while retrieval runs.
      // ...but never across the headline and the box: it fades out over the clear zone.
      const mid = w * clear.x;
      const half = w * clear.rx;
      const beamAlpha = f.beam ? f.beam.alpha * Math.min(1, Math.max(0, (Math.abs(f.beam.x - mid) - half * 0.8) / (half * 0.25))) : 0;
      if (f.beam && beamAlpha > 0.01) {
        const g = ctx!.createLinearGradient(f.beam.x - 60, 0, f.beam.x + 60, 0);
        g.addColorStop(0, "transparent");
        g.addColorStop(0.5, colors.lit);
        g.addColorStop(1, "transparent");
        ctx!.globalAlpha = 0.05 * beamAlpha;
        ctx!.fillStyle = g;
        ctx!.fillRect(f.beam.x - 60, 0, 120, h);
        ctx!.globalAlpha = 0.35 * beamAlpha;
        ctx!.fillStyle = colors.acc;
        ctx!.fillRect(f.beam.x, 0, 1, h);
      }
      for (const [i, b] of f.lit) text(ctx!, lines[i]!, colors.lit, b);
      for (const m of f.marks) {
        const l = lines[m.index]!;
        const wText = Math.min(l.len, ctx!.measureText(textOf(l)).width);
        ctx!.globalAlpha = m.alpha;
        ctx!.fillStyle = colors.acc;
        ctx!.fillRect(l.x - 3, l.y - 11, (wText + 6) * m.progress, 15);
        text(ctx!, l, m.progress > 0.5 ? colors.ink : colors.lit, Math.max(0.4, m.alpha));
      }
      ctx!.strokeStyle = colors.acc;
      ctx!.fillStyle = colors.acc;
      ctx!.lineWidth = 1.25;
      // On a phone the cited lines sit off screen, so a thread would only cut
      // across the headline: the page and its highlights stay, the threads don't.
      for (const th of w < 760 ? [] : f.threads) {
        if (th.progress <= 0) continue;
        ctx!.globalAlpha = 0.6 * th.alpha;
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
      layer = null;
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
