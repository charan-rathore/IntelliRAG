import { useEffect, useRef, type RefObject } from "react";
import type { AskStage } from "./hero";

type Pt = [number, number];
type Edge = { pts: Pt[]; depth: number };

/**
 * The hero's background: a commit graph that flows into the question box. Each
 * lane is a place an answer could live; they merge the way branches do. Small
 * lights run along them all the time. Ask, and they rush in; find the line,
 * and the one lane it came from lights up all the way back to its source. Say
 * no, and none of them does.
 *
 * One canvas, drawn at up to 60 frames a second only while on screen. With
 * reduced motion it's a still graph.
 */
export function GitLanes({ box, stage, pick }: { box: RefObject<HTMLElement | null>; stage: AskStage; pick: number | null }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const live = useRef({ stage, pick, at: 0 });
  useEffect(() => { live.current = { stage, pick, at: performance.now() }; }, [stage, pick]);

  useEffect(() => {
    const cv = ref.current!, ctx = cv.getContext("2d");
    if (!ctx) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const rand = (n: number) => { const x = Math.sin(n * 91.7 + 13.1) * 43758.5453; return x - Math.floor(x); };
    let w = 0, h = 0, raf = 0, seen = false, last = 0;
    let edges: Edge[] = [], nodes: Array<{ p: Pt; depth: number }> = [], routes: Pt[][] = [];
    let ink = "255,255,255", hot = "#f3e15a", bg = "#000";
    type Light = { route: number; d: number; v: number };
    let lights: Light[] = [];
    const hand = { x: -9999, y: -9999 };

    /** Straight, then a smooth change of lane, like `git log --graph` drawn with care. */
    const bend = (a: Pt, b: Pt): Pt[] => {
      const run = Math.min(70, Math.abs(b[0] - a[0]) * 0.8), dir = Math.sign(b[0] - a[0]), x0 = b[0] - dir * run, out: Pt[] = [a];
      for (let i = 0; i <= 18; i++) { const t = i / 18, e = t * t * (3 - 2 * t); out.push([x0 + dir * run * t, a[1] + (b[1] - a[1]) * e]); }
      return out;
    };
    const layout = () => {
      const o = cv.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1), b = box.current!.getBoundingClientRect();
      w = o.width; h = o.height; cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const css = getComputedStyle(cv);
      ink = css.getPropertyValue("--lane").trim() || ink; hot = css.getPropertyValue("--lane-hot").trim() || hot; bg = css.getPropertyValue("--bg").trim() || bg;
      edges = []; nodes = []; routes = [];
      const y0 = b.top - o.top + b.height / 2;
      for (const side of [0, 1]) {
        const end = side ? b.right - o.left : b.left - o.left, far = side ? w + 20 : -20, span = end - far;
        if (Math.abs(span) < 90) continue;
        const x = (f: number) => far + span * f;
        // 15 sources, 7 branches, 3, 1. Uneven on purpose: real history is.
        const L0 = Array.from({ length: 15 }, (_, i): Pt => [x(0), y0 + (i - 7) * 45 + (rand(i + side * 40) - 0.5) * 18]);
        const L1 = [0, 1, 2, 3, 4, 5, 6].map((i): Pt => [x(0.34 + rand(i + 7 + side * 9) * 0.12), y0 + (i - 3) * 78]);
        const L2 = [-1, 0, 1].map((i): Pt => [x(0.68 + (i ? 0 : 0.06)), y0 + i * 92]);
        const L3: Pt = [x(0.9), y0], END: Pt = [end, y0];
        const up1 = (i: number) => Math.min(6, Math.floor(i / 2.15)), up2 = (i: number) => (i < 3 ? 0 : i < 4 ? 1 : 2);
        const add = (a: Pt, c: Pt, depth: number) => { const pts = bend(a, c); edges.push({ pts, depth }); return pts; };
        const e2 = L2.map((p) => add(p, L3, 3)), e1 = L1.map((p, i) => add(p, L2[up2(i)]!, 2)), e0 = L0.map((p, i) => add(p, L1[up1(i)]!, 1)), tail = add(L3, END, 4);
        L0.forEach((_, i) => routes.push([...e0[i]!, ...e1[up1(i)]!, ...e2[up2(up1(i))]!, ...tail]));
        for (const p of L1) nodes.push({ p, depth: 2 }); for (const p of L2) nodes.push({ p, depth: 3 }); nodes.push({ p: L3, depth: 4 });
        // Commits with no merge, here and there along the way in.
        L0.forEach((p, i) => { if (rand(i * 3 + side) > 0.45) nodes.push({ p: [p[0] + span * (0.08 + rand(i + 60) * 0.14), p[1]], depth: 1 }); });
      }
      lights = routes.length ? Array.from({ length: 14 }, (_, i) => ({ route: Math.floor(rand(i + 5) * routes.length), d: rand(i + 77), v: 0.05 + rand(i + 31) * 0.06 })) : [];
    };
    const near = (x: number, y: number) => Math.max(0, 1 - Math.hypot(x - hand.x, y - hand.y) / 170);
    const line = (pts: Pt[], from: number, to: number) => {
      ctx.beginPath();
      const n = pts.length - 1, a = Math.max(0, from) * n, b = Math.min(1, to) * n;
      const at = (t: number): Pt => { const i = Math.min(n - 1, Math.floor(t)), f = t - i; return [pts[i]![0] + (pts[i + 1]![0] - pts[i]![0]) * f, pts[i]![1] + (pts[i + 1]![1] - pts[i]![1]) * f]; };
      ctx.moveTo(...at(a)); for (let i = Math.ceil(a); i < b; i++) ctx.lineTo(...pts[i]!); ctx.lineTo(...at(b)); ctx.stroke();
      return at(b);
    };
    const draw = (t: number, dt: number) => {
      const s = live.current, since = (t - s.at) / 1000;
      ctx.clearRect(0, 0, w, h); ctx.lineCap = "round"; ctx.lineJoin = "round";
      for (const e of edges) {
        const m = e.pts[9]!, lift = near(m[0], m[1]);
        ctx.strokeStyle = `rgba(${ink},${0.07 + e.depth * 0.035 + lift * 0.3})`; ctx.lineWidth = 1.25;
        line(e.pts, 0, 1);
      }
      const rush = s.stage === "reading" ? 7 : 1, dim = s.stage === "refused" ? Math.max(0, 1 - since * 2.5) : s.stage === "found" ? 0.5 : 1;
      for (const l of lights) {
        l.d += l.v * dt * rush;
        if (l.d > 1.12) { l.d = -0.05 - Math.random() * 0.25; l.route = Math.floor(Math.random() * routes.length); }
        const tail = s.stage === "reading" ? 0.16 : 0.07;
        for (let k = 0; k < 4; k++) {
          const b = l.d - (tail * k) / 4, a = b - tail / 4;
          if (b <= 0 || a >= 1) continue;
          ctx.strokeStyle = `rgba(${ink},${0.75 * dim * (1 - k / 4)})`; ctx.lineWidth = 1.6; line(routes[l.route]!, a, b);
        }
      }
      const lit = s.stage === "found" && s.pick !== null && routes.length ? routes[s.pick % routes.length]! : null;
      if (lit) {
        const grow = Math.min(1, since / 0.7), e = 1 - (1 - grow) ** 3;
        ctx.strokeStyle = hot; ctx.globalAlpha = 0.16; ctx.lineWidth = 8; line(lit, 1 - e, 1); ctx.globalAlpha = 1; ctx.lineWidth = 2; line(lit, 1 - e, 1);
      }
      for (const n of nodes) {
        const on = lit?.some((p) => Math.abs(p[0] - n.p[0]) < 1 && Math.abs(p[1] - n.p[1]) < 1) && since > 0.3;
        ctx.beginPath(); ctx.arc(n.p[0], n.p[1], n.depth === 1 ? 2.5 : 4, 0, 7); ctx.fillStyle = on ? hot : bg; ctx.fill();
        ctx.lineWidth = 1.25; ctx.strokeStyle = on ? hot : `rgba(${ink},${0.22 + n.depth * 0.06 + near(...n.p) * 0.5})`; ctx.stroke();
      }
    };
    const loop = (t: number) => { raf = seen ? requestAnimationFrame(loop) : 0; draw(t, Math.min(0.05, (t - last) / 1000)); last = t; };
    const start = () => { if (still) draw(performance.now() + 5000, 0); else if (seen && !raf) { last = performance.now(); raf = requestAnimationFrame(loop); } };
    const move = (e: PointerEvent) => { const o = cv.getBoundingClientRect(); hand.x = e.clientX - o.left; hand.y = e.clientY - o.top; };
    layout(); start();
    const ro = new ResizeObserver(() => { layout(); if (still) start(); }); ro.observe(cv); if (box.current) ro.observe(box.current);
    const io = new IntersectionObserver(([e]) => { seen = !!e?.isIntersecting; start(); }); io.observe(cv);
    addEventListener("pointermove", move, { passive: true });
    return () => { seen = false; cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); removeEventListener("pointermove", move); };
  }, [box]);
  return <canvas ref={ref} className="gl" aria-hidden="true" />;
}
