import { useEffect, useRef } from "react";
import type { AskStage } from "../hero";
import type { Room } from "./room";
import type { Print } from "./typeset";

/**
 * The file you're asking, printed out under a lamp. When it answers, the page
 * turns to the right place and a highlighter marks the line. Decorative to a
 * screen reader: the same line is on the page as text.
 */
export function Desk({ text, name, hits, stage }: { text: string | null; name: string; hits: number[]; stage: AskStage }) {
  const cv = useRef<HTMLCanvasElement>(null), room = useRef<Room | null>(null), print = useRef<Print | null>(null), first = useRef(true);
  const key = hits.join(), latest = useRef({ text, name, key, stage });
  latest.current = { text, name, key, stage };
  const lay = useRef<() => void>(() => {}), mark = useRef<() => void>(() => {});
  useEffect(() => {
    const el = cv.current!, still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0, off = false, seen = true;
    const tick = () => { raf = 0; const r = room.current; if (!r || !seen) return; r.draw(); if (r.busy()) raf = requestAnimationFrame(tick); };
    const wake = () => { if (!raf && !off) raf = requestAnimationFrame(tick); };
    const eye = new IntersectionObserver(([e]) => { seen = e!.isIntersecting; if (seen) wake(); });
    const fit = () => { const r = room.current; if (!r) return; const b = el.parentElement!.getBoundingClientRect(); r.size(b.width, b.height); r.frame(window.innerWidth < 1000 ? 0 : 0.245, 0); };
    const grow = new ResizeObserver(fit);
    void Promise.all([import("./room"), import("./typeset"), document.fonts?.load('24px "Hanken Grotesk"'), document.fonts?.load('650 24px "Hanken Grotesk"'), document.fonts?.load('20px "Geist Mono"')]).then(([a, b]) => {
      if (off) return;
      try { room.current = a.buildRoom(el, wake); } catch { return; } // No WebGL: the lit gradient behind stays.
      lay.current = () => { const t = latest.current; if (!t.text) return; print.current = b.typeset(t.text, t.name); room.current!.lay(print.current); mark.current(); };
      mark.current = () => {
        const t = latest.current, p = print.current; if (!p) return;
        const at = t.stage === "found" && t.key ? t.key.split(",").flatMap((n) => p.where(Number(n))) : null;
        if (t.stage === "reading") return;
        room.current!.mark(at, still || first.current); if (at) first.current = false;
      };
      grow.observe(el.parentElement!); eye.observe(el); fit(); lay.current(); el.dataset.on = "";
    });
    return () => { off = true; cancelAnimationFrame(raf); eye.disconnect(); grow.disconnect(); room.current?.dispose(); room.current = null; };
  }, []);
  useEffect(() => { lay.current(); }, [text, name]);
  useEffect(() => { mark.current(); }, [key, stage]);
  return <div className="desk" aria-hidden="true"><canvas ref={cv} /></div>;
}
