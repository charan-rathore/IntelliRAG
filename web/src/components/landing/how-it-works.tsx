import { useEffect, useMemo, useRef, useState } from "react";
import { layoutMap } from "@/lib/motion/doc-map";
import { CHUNK_OVERLAP_TOKENS, CHUNK_SIZE_TOKENS } from "@/lib/rag/types";
import { Answer, DocMap, Ranking, type Stage } from "./evidence-desk";
import { DESK_RUNS, DOC_MAP, PASSAGES } from "./desk-data";

/**
 * "How it works", told on the same run the hero plays: the steps scroll on the
 * left and one visual on the right follows the step you're reading. Each step
 * is one stage of the real pipeline, and every number in it comes from
 * desk-data.ts. Below 1,080 px each step carries its own visual instead.
 */
const ANSWERED = DESK_RUNS.find((r) => r.outcome === "cited")!;
const REFUSED = DESK_RUNS.find((r) => r.outcome === "refused")!;
const KEPT = ANSWERED.passages.filter((p) => p.kept);
const DROPPED = ANSWERED.passages.length - KEPT.length;
const MAP_LARGE = { cols: 4, colWidth: 46, gap: 12, pitch: 1.9, maxChars: 96 };
const fmt = (n: number) => n.toLocaleString("en-US");

type Step = { title: string; body: string; stage: Stage; tint?: boolean; panel: "map" | "rank" | "pack" | "answer" };
const STEPS: Step[] = [
  {
    title: "Split the source into passages",
    body: `The README's ${fmt(DOC_MAP.length)} lines become ${ANSWERED.searched} passages of about ${CHUNK_SIZE_TOKENS} tokens. A cut prefers a heading, then a blank line, then the end of a sentence, and each passage repeats the last ${CHUNK_OVERLAP_TOKENS} tokens of the one before so nothing falls between two. Each keeps its section path, so a citation can say where it came from.`,
    stage: "ask",
    tint: true,
    panel: "map",
  },
  {
    title: "Score every passage against the question",
    body: `Keyword match on the question's distinctive words, plus meaning when a model is configured, fused by rank and calibrated so scores mean the same thing from one question to the next. For “${ANSWERED.question}”, all ${ANSWERED.candidates} passages get a score.`,
    stage: "search",
    panel: "rank",
  },
  {
    title: "Let the gate decide what may be cited",
    body: `A passage can be cited only if it scores at least 62% of the best one and clears the ${ANSWERED.floor} floor with distinctive words in common. Here ${KEPT.length} pass and ${DROPPED} fall back: you can still inspect them, but nothing may cite them.`,
    stage: "gate",
    panel: "rank",
  },
  {
    title: "Pack proof, not the whole topic",
    body: `At most three passages and ${fmt(ANSWERED.budget)} tokens go to the answer. The two kept here use ${fmt(ANSWERED.tokens)}. No model has run yet: the evidence is settled first.`,
    stage: "gate",
    panel: "pack",
  },
  {
    title: "Cite every sentence, or say no",
    body: `Each sentence carries the exact line that proves it. Ask for something the README doesn't have and the closest passage is struck out, even at ${REFUSED.passages[0]!.score.toFixed(3)}: no citation, no guess. In the eval, 5 of 5 unanswerable questions were refused.`,
    stage: "answer",
    panel: "answer",
  },
];

function Pack() {
  return (
    <div className="hw-pack" aria-hidden="true">
      <p className="hw-pack-head">
        <span>Context sent to the answer</span>
        <span className="dk-score">
          {fmt(ANSWERED.tokens)} / {fmt(ANSWERED.budget)} tokens
        </span>
      </p>
      <div className="hw-pack-bar">
        {KEPT.map((p, i) => (
          <span key={p.chunk} style={{ ["--w" as string]: p.tokenCount / ANSWERED.budget, ["--i" as string]: i }}>
            <code>{p.section}</code>
            <small>{fmt(p.tokenCount)}</small>
          </span>
        ))}
      </div>
      <p className="hw-pack-foot">
        {fmt(ANSWERED.budget - ANSWERED.tokens)} tokens left unused rather than filled with passages the gate rejected.
      </p>
    </div>
  );
}

function Visual({ step, large }: { step: Step; large?: boolean }) {
  const layout = useMemo(() => layoutMap(DOC_MAP, large ? MAP_LARGE : { ...MAP_LARGE, colWidth: 40, gap: 10, pitch: 2 }), [large]);
  const canvas = useRef<HTMLCanvasElement>(null);
  return (
    <figure className="dk hw-visual" data-stage={step.stage} data-outcome="cited">
      <div className="dk-map" aria-hidden="true">
        <p className="dk-map-label">
          README.md
          <span>
            {fmt(DOC_MAP.length)} lines, {ANSWERED.searched} passages
          </span>
        </p>
        <DocMap layout={layout} run={ANSWERED} stage={step.stage} canvasRef={canvas} tint={step.tint} />
      </div>
      <div className="hw-panel">
        {step.panel === "map" && (
          <ol className="hw-cuts" aria-hidden="true">
            {PASSAGES.slice(0, 7).map((p) => (
              <li key={p.chunk}>
                <span className="dk-score">{p.chunk + 1}</span>
                <span className="hw-cut-path">{p.heading.split(" > ").join(" › ")}</span>
                <span className="dk-score">{fmt(p.tokens)}</span>
              </li>
            ))}
            <li className="hw-cuts-more">
              and {PASSAGES.length - 7} more, {fmt(PASSAGES.reduce((n, p) => n + p.tokens, 0))} tokens in all
            </li>
          </ol>
        )}
        {step.panel === "rank" && (
          <>
            <p className="dk-q">{ANSWERED.question}</p>
            <Ranking run={ANSWERED} />
          </>
        )}
        {step.panel === "pack" && <Pack />}
        {step.panel === "answer" && (
          <div className="hw-outcomes">
            <div>
              <p className="dk-q">{ANSWERED.question}</p>
              <Answer run={ANSWERED} />
            </div>
            <div>
              <p className="dk-q">{REFUSED.question}</p>
              <Answer run={REFUSED} />
            </div>
          </div>
        )}
      </div>
    </figure>
  );
}

export function HowItWorks() {
  const [active, setActive] = useState(0);
  const refs = useRef<Array<HTMLElement | null>>([]);
  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.step));
      },
      { rootMargin: "-48% 0px -48% 0px" },
    );
    for (const el of refs.current) if (el) io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div className="hw">
      <ol className="hw-steps">
        {STEPS.map((s, i) => (
          <li
            key={s.title}
            ref={(el) => {
              refs.current[i] = el;
            }}
            data-step={i}
            className={`hw-step ${i === active ? "is-active" : ""}`}
          >
            <p className="hw-n">{i + 1}</p>
            <h3 className="lp-h3">{s.title}</h3>
            <p className="hw-body">{s.body}</p>
            <div className="hw-inline">
              <Visual step={s} />
            </div>
          </li>
        ))}
      </ol>
      <div className="hw-sticky">
        <Visual step={STEPS[active]!} large />
      </div>
    </div>
  );
}
