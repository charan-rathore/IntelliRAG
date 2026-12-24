import { Band } from "./squares/blocks";
import { Cells } from "./squares/cells";
import { mark } from "./squares/scenes";
import { EVALS } from "./evals-data";
import { REAL_QUESTIONS } from "./hero-data";

const row = (id: string) => EVALS.find((e) => e.id === id)!;
/** Three results from the runs in eval/, before and after, in words anyone can follow. */
const STATS = [
  { row: row("issues-top1"), base: "text match", says: "finds the right file first, on 170 real bug reports" },
  { row: row("follow-ups"), base: "no memory", says: "finds everything a follow‑up question needs" },
  { row: { id: "real", stats: { base: REAL_QUESTIONS.before / REAL_QUESTIONS.n, ours: REAL_QUESTIONS.right / REAL_QUESTIONS.n } }, base: "the old gate", says: `of ${REAL_QUESTIONS.n} questions strangers asked on GitHub, answered or refused correctly` },
];
const pct = (x: number) => Math.round(x * 100);

export function Proof() {
  return (
    <section id="results" aria-labelledby="lp-proof">
      <Band id="lp-proof" title={<>We measure it, including where<br />it's still not good enough.</>} lede="Real bug reports and real questions, scored on every change." />
      <ul className="marks">
        {STATS.map(({ row: r, base, says }) => (
          <li key={r.id}>
            <strong>{pct(r.stats.ours)}%</strong>
            <p>{says}. <span>It was {pct(r.stats.base)}% with {base}.</span></p>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Closing() {
  return (
    <section id="end" className="in cl-in" aria-labelledby="lp-end">
      <div className="cl">
        <Cells size={13} scene={mark} still={4} className="cl-field" />
        <h2 id="lp-end" className="lp-h2">Point it at your repo.<br />Ask it something hard.</h2>
        <p className="lp-sub">Free and open source. Runs without an API key.</p>
        <div className="lp-hero-cta">
          <a className="lp-btn lp-btn-solid" href="/lab">Use it on your repo</a>
          <a className="lp-btn lp-btn-ghost" href="https://github.com/charan-rathore/IntelliRAG"><i className="gh" aria-hidden="true" />Star it</a>
        </div>
      </div>
    </section>
  );
}
