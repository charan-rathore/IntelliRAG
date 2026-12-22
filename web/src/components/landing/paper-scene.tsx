import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { clausesOf, type AskResult } from "@/lib/landing-ask";
import { AGREEMENT } from "./paper-data";

export type PaperStage = "idle" | "reading" | "found";
export type PaperAnswer = AskResult & { question: string; verdict: string };

/** How long the reading takes. The CSS uses the same number (--read). */
export const READ_SECONDS = 1.7;
const DOC = clausesOf(AGREEMENT);

/**
 * The document on the left, the answer on the right, and the line between
 * them. A bar reads down the page; then everything that isn't the answer steps
 * back and the sentence that is gets highlighted. When the page doesn't say,
 * nothing is highlighted and the answer says so.
 */
export function PaperScene({ stage, answer }: { stage: PaperStage; answer: PaperAnswer }) {
  const scene = useRef<HTMLDivElement>(null);
  const view = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const [slide, setSlide] = useState(0);
  const [wire, setWire] = useState("");
  const refused = answer.outcome === "refused";
  const hits = useMemo(() => new Set(stage === "found" ? answer.quotes : []), [stage, answer]);

  // Bring the line into view, then draw the wire once the page has settled.
  useLayoutEffect(() => {
    setWire("");
    const room = Math.max(0, page.current!.offsetHeight - view.current!.clientHeight);
    const mark = page.current!.querySelector<HTMLElement>("mark");
    if (stage === "reading") setSlide(room);
    else if (stage === "found" && mark) setSlide(Math.min(room, Math.max(0, mark.offsetTop - view.current!.clientHeight * 0.24)));
    else setSlide(0);
  }, [stage, answer]);
  useEffect(() => {
    if (stage !== "found" || refused) return;
    const measure = () => {
      const o = scene.current!.getBoundingClientRect();
      const m = page.current!.querySelector("mark")?.getClientRects()[0], a = scene.current!.querySelector(".ps-a")?.getBoundingClientRect();
      const v = view.current!.getBoundingClientRect();
      if (!m || !a || a.left < v.right) return setWire("");
      // It leaves from the page's margin, level with the line, so it never crosses text.
      const x0 = v.right - o.left - 22, y0 = m.top + m.height / 2 - o.top, x1 = a.left - o.left - 14, y1 = a.top + 19 - o.top;
      setWire(`M${x0},${y0} C${x0 + (x1 - x0) * 0.55},${y0} ${x0 + (x1 - x0) * 0.45},${y1} ${x1},${y1}`);
    };
    const id = window.setTimeout(measure, 640);
    window.addEventListener("resize", measure);
    return () => { window.clearTimeout(id); window.removeEventListener("resize", measure); };
  }, [stage, answer, refused]);

  const clause = DOC.clauses.find((c) => c.sentences.some((x) => answer.quotes.includes(x)));
  const lit = (x: string, key: number) => (hits.has(x) ? <mark key={key}>{x} </mark> : <span key={key}>{x} </span>);
  return (
    <div ref={scene} className="ps" data-stage={stage} data-outcome={answer.outcome}>
      <div ref={view} className="ps-view">
        <div ref={page} className="ps-page" role="document" aria-label="Sample rental agreement" style={{ transform: `translateY(${-slide}px)` }}>
          <p className="ps-title">{DOC.title}</p>
          <p>{DOC.intro.map(lit)}</p>
          {DOC.clauses.map((c) => (
            <div key={c.title}>
              <p className="ps-h">{c.title}</p>
              <p>{c.sentences.map(lit)}</p>
            </div>
          ))}
        </div>
        <i className="ps-scan" aria-hidden="true" />
      </div>
      <div className="ps-side" aria-live="polite">
        {stage !== "idle" && <p key={answer.question} className="ps-q">{answer.question}</p>}
        {stage === "reading" && (
          <p className="ps-busy">
            Reading {DOC.clauses.length} clauses
            <span aria-hidden="true">{DOC.clauses.map((c, i) => <i key={c.title} style={{ ["--i" as string]: i }} />)}</span>
          </p>
        )}
        {stage === "found" && (
          <div key={`a-${answer.question}`} className="ps-reply">
            <p className="ps-a">{answer.verdict}</p>
            {refused ? (
              <p className="ps-src">
                Checked all {DOC.clauses.length} clauses. {answer.absent.length ? `“${answer.absent[0]}” never comes up.` : "None of them covers it."} You get a no, not a guess.
              </p>
            ) : (
              <p className="ps-src"><b>{clause?.title}</b></p>
            )}
          </div>
        )}
      </div>
      <svg className="ps-wire" aria-hidden="true">{wire && <path d={wire} pathLength={1} />}</svg>
    </div>
  );
}
