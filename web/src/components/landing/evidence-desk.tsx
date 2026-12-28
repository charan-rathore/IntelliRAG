import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { DeskRun } from "@/lib/landing-desk";
import { layoutMap, passageAnchor, type MapLayout } from "@/lib/motion/doc-map";
import { DESK_RUNS, DOC_MAP } from "./desk-data";

/**
 * The hero's evidence desk: one question going through the product, left to
 * right. The document map is the whole README the demo answers from; the desk
 * is what retrieval and the gate decided about it. Every row, score and reason
 * comes from desk-data.ts, which the product's own retrieval generates.
 *
 * Stages per run: ask (the question is typed) → search (passages light up in
 * the map, rows fill with their scores) → gate (the cut is drawn; rows under
 * it fall back, kept passages turn yellow) → answer (sentences cite the kept
 * lines, or the refusal). It loops between the answered and the refused run,
 * pauses off screen and in hidden tabs, and shows the finished state with no
 * motion when reduced motion is set.
 */
export type Stage = "ask" | "search" | "gate" | "answer";
const ORDER: Stage[] = ["ask", "search", "gate", "answer"];
const HOLD: Record<Stage, (r: DeskRun) => number> = {
  ask: (r) => r.question.length * 24 + 450,
  search: () => 1500,
  gate: () => 1300,
  answer: (r) => (r.outcome === "cited" ? 5600 : 4600),
};
export const at = (s: Stage, min: Stage) => ORDER.indexOf(s) >= ORDER.indexOf(min);

export function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const q = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(q.matches);
    const on = () => setReduced(q.matches);
    q.addEventListener("change", on);
    return () => q.removeEventListener("change", on);
  }, []);
  return reduced;
}

/** Plays the runs in a loop while `root` is on screen and the tab is visible. */
function useDeskLoop(root: React.RefObject<HTMLElement | null>, runs: DeskRun[], reduced: boolean) {
  const [runIndex, setRunIndex] = useState(0);
  const [stage, setStage] = useState<Stage>("answer");
  const [typed, setTyped] = useState(runs[0]!.question.length);
  const [live, setLive] = useState(false);
  const [held, setHeld] = useState(false);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    let seen = false;
    const sync = () => setLive(seen && document.visibilityState === "visible");
    const io = new IntersectionObserver(([e]) => {
      seen = e!.isIntersecting;
      sync();
    });
    io.observe(el);
    document.addEventListener("visibilitychange", sync);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", sync);
    };
  }, [root]);

  // Start the first run from the top once the desk is first seen.
  const started = useRef(false);
  useEffect(() => {
    if (live && !reduced && !started.current) {
      started.current = true;
      setStage("ask");
      setTyped(0);
    }
  }, [live, reduced]);

  const run = runs[runIndex]!;
  useEffect(() => {
    if (!live || reduced || held || !started.current) return;
    if (stage === "ask" && typed < run.question.length) {
      const id = window.setTimeout(() => setTyped((n) => n + 1), 24);
      return () => window.clearTimeout(id);
    }
    const id = window.setTimeout(() => {
      const next = ORDER.indexOf(stage) + 1;
      if (next < ORDER.length) setStage(ORDER[next]!);
      else {
        setRunIndex((i) => (i + 1) % runs.length);
        setStage("ask");
        setTyped(0);
      }
    }, stage === "ask" ? 450 : HOLD[stage](run));
    return () => window.clearTimeout(id);
  }, [live, reduced, held, stage, typed, run, runs.length]);

  /** A visitor picked a run: show it, replayed unless motion is reduced. */
  const pick = useCallback(
    (i: number) => {
      setRunIndex(i);
      setHeld(false);
      started.current = true;
      if (reduced) {
        setStage("answer");
        setTyped(runs[i]!.question.length);
      } else {
        setStage("ask");
        setTyped(0);
      }
    },
    [reduced, runs],
  );
  return { run, runIndex, stage: reduced ? "answer" : stage, typed: reduced ? run.question.length : typed, pick, setHeld };
}

export const MAP = { cols: 4, colWidth: 34, gap: 9, pitch: 2, maxChars: 96 };

export function DocMap({
  layout,
  run,
  stage,
  canvasRef,
  tint = false,
}: {
  layout: MapLayout;
  run: DeskRun;
  stage: Stage;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  /** Shade alternate passages, to show where the document was cut. */
  tint?: boolean;
}) {
  // Per passage: how lit it is (0..1) and whether it is kept (yellow).
  const targets = useMemo(() => {
    const top = run.passages[0]?.score || 1;
    const m = new Map<number, { lit: number; kept: boolean }>();
    if (at(stage, "search"))
      for (const p of run.passages) {
        const kept = p.kept && at(stage, "gate");
        const lit = at(stage, "gate") ? (kept ? 1 : 0) : 0.35 + 0.65 * (p.score / top);
        m.set(p.chunk, { lit, kept });
      }
    return m;
  }, [run, stage]);

  const current = useRef(new Map<number, { lit: number; kept: boolean }>());
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(layout.width * dpr);
    canvas.height = Math.round(layout.height * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const css = getComputedStyle(canvas);
    const ink = css.getPropertyValue("--map-ink").trim() || "#888";
    const head = css.getPropertyValue("--map-head").trim() || "#aaa";
    const lit = css.getPropertyValue("--map-lit").trim() || "#fff";
    const acc = css.getPropertyValue("--acc").trim() || "#f3e15a";
    const keptInk = css.getPropertyValue("--map-kept").trim() || acc;
    const start = new Map(current.current);
    const t0 = performance.now();
    // The search sweep runs down the document; a passage lights as it passes.
    const order = [...new Set(DOC_MAP.map((l) => l[3]))];
    const sweep = stage === "search" ? 1100 : 0;
    const fade = 520;
    let raf = 0;
    const draw = (now: number) => {
      const t = now - t0;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, layout.width, layout.height);
      const state = new Map<number, { lit: number; kept: boolean }>();
      for (const chunk of new Set([...start.keys(), ...targets.keys()])) {
        const from = start.get(chunk) ?? { lit: 0, kept: false };
        const to = targets.get(chunk) ?? { lit: 0, kept: false };
        const delay = sweep ? (order.indexOf(chunk) / order.length) * sweep : 0;
        const u = Math.min(1, Math.max(0, (t - delay) / fade));
        const e = 1 - (1 - u) ** 3;
        state.set(chunk, { lit: from.lit + (to.lit - from.lit) * e, kept: e > 0.5 ? to.kept : from.kept });
      }
      if (tint) {
        ctx.globalAlpha = 0.16;
        ctx.fillStyle = lit;
        for (const [chunk, list] of layout.spans) {
          if (chunk % 2) continue;
          for (const sp of list) ctx.fillRect(sp.x - 2, sp.y0, sp.w + 4, sp.y1 - sp.y0);
        }
      }
      // Kept passages get a highlighter band behind their lines.
      for (const [chunk, s] of state) {
        if (!s.kept || s.lit < 0.02) continue;
        ctx.globalAlpha = 0.28 * s.lit;
        ctx.fillStyle = acc;
        for (const sp of layout.spans.get(chunk) ?? []) ctx.fillRect(sp.x - 2, sp.y0 - 1, sp.w + 4, sp.y1 - sp.y0 + 1);
      }
      for (const st of layout.strokes) {
        const s = state.get(st.chunk);
        const l = s?.lit ?? 0;
        ctx.globalAlpha = st.kind === 1 ? 0.9 : 0.55 + 0.45 * l;
        ctx.fillStyle = l > 0.02 ? (s!.kept ? keptInk : lit) : st.kind === 1 ? head : ink;
        if (l > 0.02 && !s!.kept) ctx.globalAlpha = 0.35 + 0.65 * l;
        ctx.fillRect(st.x, st.y, st.w, st.kind === 1 ? 1.4 : 1);
      }
      current.current = state;
      if (t < sweep + fade + 40) raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [layout, targets, stage, canvasRef, tint]);

  return <canvas ref={canvasRef} className="dk-map-canvas" style={{ width: layout.width, height: layout.height }} aria-hidden="true" />;
}

function Bar({ score, cut, floor }: { score: number; cut: number; floor: number }) {
  return (
    <span className="dk-bar" aria-hidden="true">
      <i style={{ ["--s" as string]: score }} />
      <b className="dk-rule dk-rule-floor" style={{ ["--x" as string]: floor }} />
      <b className="dk-rule dk-rule-cut" style={{ ["--x" as string]: cut }} />
    </span>
  );
}

export function Answer({ run }: { run: DeskRun }) {
  if (run.outcome === "refused")
    return (
      <div className="dk-answer dk-refused">
        <p className="dk-verdict">Not in the indexed corpus.</p>
        <p className="dk-reason">{run.refusal}</p>
        <p className="dk-reason">Nothing is cited, and no model is asked to guess.</p>
      </div>
    );
  return (
    <div className="dk-answer">
      <p className="dk-prose">
        {run.answer.map((a) => (
          <span key={a.n} className="dk-sent" style={{ ["--n" as string]: a.n }}>
            {a.text.split("`").map((part, i) => (i % 2 ? <code key={i}>{part}</code> : part))}
            <sup className="dk-n">{a.n}</sup>{" "}
          </span>
        ))}
      </p>
      <ol className="dk-quotes">
        {run.answer.map((a) => (
          <li key={a.n} style={{ ["--n" as string]: a.n }}>
            <span className="dk-n">{a.n}</span>
            <q>
              <mark>{a.quote}</mark>
            </q>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function Ranking({ run, rowsRef }: { run: DeskRun; rowsRef?: React.RefObject<HTMLOListElement | null> }) {
  return (
    <div className="dk-rank" aria-hidden="true">
      <p className="dk-rank-head">
        <span>Passage</span>
        <span>Calibrated score</span>
      </p>
      <ol ref={rowsRef} className="dk-rows" key={run.id}>
        {run.passages.map((p, i) => (
          <li
            key={p.chunk}
            data-chunk={p.chunk}
            className={`dk-row ${p.kept ? "is-kept" : "is-dropped"} ${!p.kept && p.score >= run.cut ? "is-explained" : ""}`}
            style={{ ["--i" as string]: i }}
          >
            {/* Identifiers are code; a heading that is a sentence is not. */}
            {/\s/.test(p.section) ? (
              <span className="dk-sec dk-sec-prose" title={p.section}>
                {p.section}
              </span>
            ) : (
              <code className="dk-sec">{p.section}</code>
            )}
            <Bar score={p.score} cut={run.cut} floor={run.floor} />
            <span className="dk-score">{p.score.toFixed(3)}</span>
            {/* Only where the bar alone would mislead: above the cut, still dropped. */}
            {!p.kept && p.score >= run.cut && <span className="dk-why">{p.why}</span>}
          </li>
        ))}
      </ol>
      <p className="dk-legend">
        <span className="dk-key dk-key-cut" /> cut at 62% of the best ({run.cut.toFixed(3)})
        <span className="dk-key dk-key-floor" /> floor {run.floor}
      </p>
    </div>
  );
}

export function EvidenceDesk({
  onQuestion,
  onScene,
}: {
  onQuestion?: (q: string) => void;
  /** Told about each stage as it starts, so the lamp can follow (evidence-field.tsx). */
  onScene?: (scene: { stage: Stage; run: DeskRun }) => void;
}) {
  const root = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();
  const { run, runIndex, stage, typed, pick, setHeld } = useDeskLoop(root, DESK_RUNS, reduced);
  const layout = useMemo(() => layoutMap(DOC_MAP, MAP), []);
  const canvas = useRef<HTMLCanvasElement>(null);
  const rows = useRef<HTMLOListElement>(null);
  const [threads, setThreads] = useState<Array<{ d: string; key: string }>>([]);

  useEffect(() => {
    if (stage === "answer") onQuestion?.(run.question);
  }, [stage, run, onQuestion]);

  useEffect(() => {
    onScene?.({ stage, run });
  }, [stage, run, onScene]);

  // Threads run from each kept passage in the map to its row on the desk.
  useLayoutEffect(() => {
    const el = root.current;
    const cv = canvas.current;
    const list = rows.current;
    if (!el || !cv || !list || !at(stage, "gate")) {
      setThreads([]);
      return;
    }
    const measure = () => {
      const box = el.getBoundingClientRect();
      const c = cv.getBoundingClientRect();
      if (!c.width) return setThreads([]);
      const out: Array<{ d: string; key: string }> = [];
      for (const p of run.passages.filter((x) => x.kept)) {
        const a = passageAnchor(layout, p.chunk);
        const row = list.querySelector<HTMLElement>(`[data-chunk="${p.chunk}"]`);
        if (!a || !row) continue;
        const r = row.getBoundingClientRect();
        const x0 = c.left - box.left + a.x + 3;
        const y0 = c.top - box.top + a.y;
        const x1 = r.left - box.left - 6;
        const y1 = r.top - box.top + r.height / 2;
        const mx = (x1 - x0) * 0.5;
        out.push({ key: `${run.id}-${p.chunk}`, d: `M${x0},${y0} C${x0 + mx},${y0} ${x1 - mx},${y1} ${x1},${y1}` });
      }
      setThreads(out);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [stage, run, layout]);

  // While the next question is typed, the last result stays on the stage, dimmed.
  const [past, setPast] = useState<DeskRun>(DESK_RUNS[0]!);
  useEffect(() => {
    if (stage === "answer") setPast(run);
  }, [stage, run]);

  const kept = run.passages.filter((p) => p.kept).length;
  return (
    <figure
      ref={root}
      className="dk"
      data-stage={stage}
      data-outcome={run.outcome}
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      <div className="dk-map" aria-hidden="true">
        <p className="dk-map-label">
          README.md
          <span>
            {DOC_MAP.length.toLocaleString("en-US")} lines, {run.searched} passages
          </span>
        </p>
        <DocMap layout={layout} run={run} stage={stage} canvasRef={canvas} />
      </div>

      <svg className="dk-threads" aria-hidden="true">
        {threads.map((t) => (
          <path key={t.key} d={t.d} pathLength={1} />
        ))}
      </svg>

      <div className="dk-card">
        <div className="dk-head">
          <p className="dk-src">Real retrieval on the p-queue README</p>
          <div className="dk-tabs" role="tablist" aria-label="Example">
            {DESK_RUNS.map((r, i) => (
              <button
                key={r.id}
                type="button"
                role="tab"
                aria-selected={i === runIndex}
                className="dk-tab"
                onClick={() => pick(i)}
              >
                {r.outcome === "cited" ? "Answered" : "Refused"}
              </button>
            ))}
          </div>
        </div>

        {/* Every run is laid out here, unseen, in the same grid cell as the
            one playing. The card is always as tall as its tallest finished
            state, so the replay never moves the page under a reader. */}
        <div className="dk-stack" aria-hidden="true">
          {DESK_RUNS.map((r) => (
            <div key={r.id} className="dk-sizer">
              <p className="dk-q">{r.question}</p>
              <Ranking run={r} />
              <Answer run={r} />
            </div>
          ))}
          <div className="dk-past" data-on={stage === "ask" || undefined}>
            <p className="dk-q" />
            <Ranking run={past} />
            <Answer run={past} />
          </div>
          <div className="dk-live">
            <p className="dk-q">
              {run.question.slice(0, typed)}
              {stage === "ask" && <span className="dk-caret" />}
            </p>
            <Ranking run={run} rowsRef={rows} />
            {at(stage, "answer") && <Answer key={run.id} run={run} />}
          </div>
        </div>

        {/* What a screen reader gets: the finished run, in words. */}
        <figcaption className="dk-sr">
          {`Asked "${run.question}". The ranker scored ${run.searched} passages of the p-queue README. `}
          {run.outcome === "cited"
            ? `${kept} cleared the gate. The answer: ${run.answer.map((a) => `${a.text.replaceAll("`", "")} [${a.n}: "${a.quote}"]`).join(" ")}`
            : `None cleared the gate, so it refused: Not in the indexed corpus. ${run.refusal}`}
        </figcaption>
      </div>
    </figure>
  );
}
