import { useEffect, useRef, useState } from "react";
import type { EvalRow } from "@/lib/landing-evals";
import { EVALS } from "./evals-data";
import { GATES, LINKS } from "./landing-data";

/**
 * The evals, at the front of the page. Each row compares a baseline and
 * IntelliRAG on the same questions (evals-data.ts, generated from the runs in
 * eval/): the levels on one 0–100 axis, the gain with its 95% interval, and
 * one square per question so a regression can't hide inside an average.
 */
/** One row per kind of question; the rest stay a click away, with the tie named. */
const FIRST = new Set(["issues-top1", "follow-ups", "code-search", "refusals-hard"]);
const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const pts = (x: number, unit: EvalRow["unit"]) => {
  const v = (x * 100).toFixed(1);
  const sign = x > 0 ? "+" : x < 0 ? "−" : "±";
  return `${sign}${v.replace("-", "")} ${unit === "ndcg" ? "nDCG points" : "points"}`;
};
/** A bound of an interval: signed, no unit (the unit follows the pair). */
const bound = (x: number) => (Math.abs(x) < 5e-4 ? "0" : `${x > 0 ? "+" : "−"}${Math.abs(x * 100).toFixed(1)}`);
const level = (x: number, unit: EvalRow["unit"]) => (unit === "ndcg" ? (x * 100).toFixed(2) : pct(x));

function useSeen<T extends Element>() {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => e?.isIntersecting && (setSeen(true), io.disconnect()), { rootMargin: "0px 0px -10% 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return [ref, seen] as const;
}

function Interval({ r }: { r: EvalRow }) {
  const [lo, hi] = r.stats.ci;
  if (r.interval === "wilson")
    return (
      <span className="ev-ci">
        95% interval {(lo * 100).toFixed(0)}% to {(hi * 100).toFixed(0)}% with {r.stats.n} questions
      </span>
    );
  const touchesZero = lo <= 0 && hi >= 0;
  return (
    <span className={`ev-ci ${touchesZero ? "is-zero" : ""}`}>
      95% interval {bound(lo)} to {bound(hi)} {r.unit === "ndcg" ? "nDCG points" : "points"}
      {touchesZero && r.stats.gain !== 0 ? ": too few questions to rule out no gain" : ""}
    </span>
  );
}

function Row({ r, i }: { r: EvalRow; i: number }) {
  const s = r.stats;
  const floor = r.gate ? s.base + r.gate.floor : null;
  return (
    <li className="ev-row" style={{ ["--i" as string]: i }}>
      <div className="ev-what">
        <h3 className="ev-metric">{r.metric}</h3>
        <p className="ev-set">{r.set}</p>
        {r.gate && <p className="ev-gate">Checked on every push</p>}
        <details className="ev-how">
          <summary>How it was measured</summary>
          <p>{r.method}</p>
          {r.gate && <p>{r.gate.rule}</p>}
          <p>
            Rerun it: <code>{r.reproduce}</code>
          </p>
          <p>
            <a href={r.source}>The raw run and its README</a>
          </p>
        </details>
      </div>

      <div className="ev-chart">
        <span
          className="ev-track"
          role="img"
          aria-label={`${r.baseLabel} ${level(s.base, r.unit)}, ${r.oursLabel} ${level(s.ours, r.unit)}`}
          style={{ ["--a" as string]: s.base, ["--b" as string]: s.ours }}
        >
          <i className="ev-line" />
          {floor !== null && (
            <i className="ev-floor" style={{ ["--f" as string]: floor }} title={r.gate!.rule}>
              <span>CI floor</span>
            </i>
          )}
          <i className="ev-dot ev-base" title={`${r.baseLabel}: ${level(s.base, r.unit)}`} />
          <i className="ev-dot ev-ours" title={`${r.oursLabel}: ${level(s.ours, r.unit)}`} />
        </span>
        <p className="ev-labels" aria-hidden="true">
          <span>
            <i className="ev-key ev-base" /> {r.baseLabel} {level(s.base, r.unit)}
          </span>
          <span>
            <i className="ev-key ev-ours" /> {r.oursLabel} {level(s.ours, r.unit)}
          </span>
        </p>
        {/* One square per question, in eval order: the distribution behind the mean. */}
        <p className="ev-strip" aria-hidden="true">
          {r.moves.map((m, k) => (
            <i key={k} className={m > 0 ? "is-up" : m < 0 ? "is-down" : ""} title={`${r.items[k]}: ${m > 0 ? "better" : m < 0 ? "worse" : "same"}`} />
          ))}
        </p>
      </div>

      <div className="ev-nums">
        <p className="ev-gain">
          {r.interval === "wilson" ? `${s.better} of ${s.n} refused` : s.gain === 0 ? "No change" : pts(s.gain, r.unit)}
        </p>
        <Interval r={r} />
        <p className="ev-counts">
          <span className="is-up">{s.better} better</span>
          <span className="is-down">{s.worse} worse</span>
          <span>{s.same} same</span>
        </p>
      </div>
    </li>
  );
}

export function Evals() {
  const [ref, seen] = useSeen<HTMLOListElement>();
  return (
    <section id="evals" className="lp-section ev" aria-labelledby="lp-evals">
      <div className="lp-head">
        <h2 id="lp-evals" className="lp-h2">
          Measured question by question
        </h2>
        <p className="lp-sub">
          Each row runs a baseline and IntelliRAG on the same questions. The gain carries a 95% interval, and every
          square is one question: yellow got better, red got worse, grey didn't move. No model runs in any of these;
          they measure whether the right evidence reached the answer.
        </p>
      </div>
      <p className="ev-axis" aria-hidden="true">
        <span>0</span>
        <span>50</span>
        <span>100</span>
      </p>
      <ol ref={ref} className={`ev-rows ${seen ? "is-in" : ""}`}>
        {EVALS.filter((r) => FIRST.has(r.id)).map((r, i) => <Row key={r.id} r={r} i={i} />)}
      </ol>
      <details className="ev-more">
        <summary>Four smaller runs, including a tie</summary>
        <ol className="ev-rows is-in">
          {EVALS.filter((r) => !FIRST.has(r.id)).map((r, i) => <Row key={r.id} r={r} i={i} />)}
        </ol>
      </details>
      <div className="ev-foot">
        <p className="lp-small">
          Intervals are paired bootstraps over questions (2,000 resamples), following Miller,{" "}
          <a href="https://arxiv.org/abs/2411.00640">Adding Error Bars to Evals</a>. The refusal rows use a Wilson interval,
          because plain BM25 has no way to refuse. Small sets get wide intervals, and the page shows them as they are.
        </p>
        <div className="ev-push">
          <p className="ev-push-head">Every push also runs</p>
          <ul>
            {GATES.map((g) => (
              <li key={g.name}>
                {g.name} <span>{g.detail}</span>
              </li>
            ))}
          </ul>
          <a className="lp-link" href={LINKS.ciQuality}>
            The latest run
          </a>
        </div>
      </div>
    </section>
  );
}
