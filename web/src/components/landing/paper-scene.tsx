import { useEffect, useMemo, useRef } from "react";
import { clausesOf, type AskResult } from "@/lib/landing-ask";
import { springTo } from "@/lib/motion/lamp";
import { AGREEMENT } from "./paper-data";

export type PaperStage = "idle" | "reading" | "found";
export type PaperAnswer = AskResult & { question: string; verdict: string };

/** How long the lamp takes to read the page before it settles. */
export const READ_SECONDS = 1.9;
const ROWS = 7;

const DOC = clausesOf(AGREEMENT);

/**
 * A rental agreement on a desk in the dark, and one lamp. Ask, and the lamp
 * reads the page top to bottom, then stops on the sentence that answers you,
 * which is highlighted and tied to the answer by a thread. When the page
 * doesn't say, the lamp lifts away and nothing is highlighted.
 *
 * The page is ordinary HTML, so it's sharp, selectable and readable by a
 * screen reader. The light is one oversized gradient with a real lamp's
 * falloff, (1 + d²/h²)^-1.5, multiplied over the paper and only ever moved and
 * scaled (scaling is raising the lamp), so the browser composites it and never
 * repaints. It animates only while something moves, and not off screen.
 */
export function PaperScene({ stage, answer }: { stage: PaperStage; answer: PaperAnswer }) {
  const scene = useRef<HTMLDivElement>(null);
  const paper = useRef<HTMLDivElement>(null);
  const light = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const thread = useRef<SVGPathElement>(null);
  const hits = useMemo(() => new Set(stage === "found" ? answer.quotes : []), [stage, answer]);
  const now = useRef({ stage, since: 0, refused: answer.outcome === "refused" });
  const wake = useRef(() => {});

  useEffect(() => {
    now.current = { stage, since: performance.now(), refused: answer.outcome === "refused" };
    wake.current();
  }, [stage, answer]);

  useEffect(() => {
    const el = scene.current!, page = paper.current!, lamp = light.current!, path = thread.current!;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    // Position, height (as a scale) and how far the page has slid up.
    const s = { x: 0, vx: 0, y: 0, vy: 0, h: 1.6, vh: 0, slide: 0, vs: 0, t: 0, set: false };
    let hand = { x: 0, y: 0, until: 0 };
    let raf = 0, visible = true;

    const frame = (t: number) => {
      raf = 0;
      const { stage, since, refused } = now.current;
      const w = page.offsetWidth, h = page.offsetHeight, view = el.clientHeight;
      const u = Math.min(1, (t - since) / 1000 / READ_SECONDS);
      const mark = page.querySelector<HTMLElement>("mark");
      const room = Math.max(0, h - view + 56);
      let to = { x: w * 0.5, y: view * 0.32, h: 1.9, slide: 0 };
      if (stage === "reading") {
        // Line by line: across, then down, the way an eye goes.
        const row = Math.min(ROWS - 1, Math.floor(u * ROWS)), along = u * ROWS - row;
        to = { x: w * (0.16 + 0.68 * along), y: h * (0.08 + (0.84 * row) / (ROWS - 1)), h: 1, slide: 0 };
      } else if (stage === "found" && mark) {
        to = { x: mark.offsetLeft + Math.min(mark.offsetWidth, w * 0.7) / 2, y: mark.offsetTop + mark.offsetHeight / 2, h: 1.15, slide: 0 };
      } else if (stage === "found" && refused) to = { x: w * 0.5, y: h * 0.5, h: 0.5, slide: room / 2 };
      if (stage !== "idle" && !(stage === "found" && refused)) to.slide = Math.min(room, Math.max(0, to.y - view * 0.46));
      const held = hand.until > t && stage !== "reading";
      if (held) {
        const box = page.getBoundingClientRect();
        to = { ...to, x: hand.x - box.left, y: hand.y - box.top, h: 1 };
      }
      const dt = Math.min(0.05, s.t ? (t - s.t) / 1000 : 0);
      if (!s.set || still.matches) Object.assign(s, to, { vx: 0, vy: 0, vh: 0, vs: 0, set: true });
      else {
        const k = stage === "reading" ? 15 : 8;
        [s.x, s.vx] = springTo(s.x, s.vx, to.x, k, dt);
        [s.y, s.vy] = springTo(s.y, s.vy, to.y, k, dt);
        [s.h, s.vh] = springTo(s.h, s.vh, to.h, 6, dt);
        [s.slide, s.vs] = springTo(s.slide, s.vs, to.slide, 6, dt);
      }
      page.style.setProperty("--slide", `${-s.slide}px`);
      lamp.style.transform = `translate3d(${s.x}px, ${s.y}px, 0) translate(-50%, -50%) scale(${s.h})`;
      el.style.setProperty("--dim", stage === "found" && refused && !held ? "1" : "0");

      // The thread, from the answer to the first word of its evidence.
      if (stage === "found" && mark && card.current) {
        const o = el.getBoundingClientRect(), a = card.current.getBoundingClientRect(), b = (mark.getClientRects()[0] ?? mark.getBoundingClientRect());
        const y1 = b.top + b.height / 2 - o.top, x1 = b.left - o.left - 4;
        const above = a.top - o.top > y1;
        const x0 = Math.min(a.left - o.left + 44, x1 - 24), y0 = (above ? a.top : a.bottom) - o.top;
        path.setAttribute("d", `M${x0},${y0} C${x0},${(y0 + y1) / 2} ${x0},${y1} ${x1},${y1}`);
      }
      s.t = t;
      const moving = stage === "reading" || held || Math.abs(s.vx) + Math.abs(s.vy) + Math.abs(s.vs) > 1 || Math.abs(s.vh) > 0.002;
      if (moving && visible && !still.matches) raf = requestAnimationFrame(frame);
      else s.t = 0;
    };
    const start = () => { if (!raf && visible) raf = requestAnimationFrame(frame); };
    wake.current = start;
    const onPointer = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || still.matches) return;
      hand = { x: e.clientX, y: e.clientY, until: performance.now() + 1600 };
      start();
    };
    el.addEventListener("pointermove", onPointer, { passive: true });
    const io = new IntersectionObserver(([e]) => { visible = !!e?.isIntersecting; if (visible) start(); });
    io.observe(el);
    const ro = new ResizeObserver(start);
    ro.observe(el);
    void document.fonts?.ready.then(start);
    start();
    return () => {
      wake.current = () => {};
      cancelAnimationFrame(raf);
      el.removeEventListener("pointermove", onPointer);
      io.disconnect();
      ro.disconnect();
    };
  }, []);

  const clause = DOC.clauses.find((c) => c.sentences.some((x) => answer.quotes.includes(x)));
  const lit = (x: string, key: number) => (hits.has(x) ? <mark key={key}>{x} </mark> : <span key={key}>{x} </span>);
  return (
    <div ref={scene} className="ps" data-stage={stage} data-outcome={answer.outcome}>
      <div className="ps-pile" aria-hidden="true"><i /><i /></div>
      <div ref={paper} className="ps-paper" role="document" aria-label="Sample rental agreement">
        <p className="ps-title">{DOC.title}</p>
        <p>{DOC.intro.map(lit)}</p>
        {DOC.clauses.map((c) => (
          <div key={c.title}>
            <p className="ps-h">{c.title}</p>
            <p>{c.sentences.map(lit)}</p>
          </div>
        ))}
        <div className="ps-dark" aria-hidden="true"><div ref={light} className="ps-light" /></div>
      </div>
      <svg className="ps-thread" aria-hidden="true"><path ref={thread} pathLength={1} /></svg>
      <div ref={card} className="ps-card" aria-live="polite">
        {stage === "found" && (
          <div key={answer.question}>
            <p className="ps-q">{answer.question}</p>
            <p className="ps-a">{answer.verdict}</p>
            {answer.outcome === "found" ? (
              <p className="ps-src">From clause {clause?.title}</p>
            ) : (
              <p className="ps-src">
                {answer.absent.length ? `“${answer.absent[0]}” isn't in this agreement.` : "It's not in this agreement."} So you get a no, not a guess.
              </p>
            )}
          </div>
        )}
        {stage === "reading" && <p className="ps-q ps-busy">Reading all {DOC.clauses.length} clauses</p>}
      </div>
    </div>
  );
}
