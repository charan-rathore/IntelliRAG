import { Band } from "./squares/blocks";
import { Cells } from "./squares/cells";
import { figure, mark } from "./squares/scenes";
import { EVALS } from "./evals-data";
import { REAL_QUESTIONS } from "./hero-data";

const row = (id: string) => EVALS.find((e) => e.id === id)!;
/** Retrieval comparisons and the first-screen reader score. */
const pct = (x: number) => Math.round(x * 100);
const issues = row("issues-top1"), followUps = row("follow-ups");
const STATS = [
  { row: issues, detail: `${pct(issues.stats.base)}% text match`, says: "finds the right file first, on 170 real bug reports" },
  { row: followUps, detail: `${pct(followUps.stats.base)}% no memory`, says: "finds everything a follow‑up question needs" },
  {
    row: { id: "real", stats: { ours: (REAL_QUESTIONS.quoted + REAL_QUESTIONS.refused) / REAL_QUESTIONS.n } },
    says: `of ${REAL_QUESTIONS.n} GitHub questions answered or refused correctly by the README reader`,
    detail: `${REAL_QUESTIONS.quoted} matching quotes and ${REAL_QUESTIONS.refused} correct refusals`,
  },
];

const FIGURES = STATS.map(({ row: r }) => figure(pct(r.stats.ours)));

export function Proof() {
  return (
    <section id="results" aria-labelledby="lp-proof">
      <Band id="lp-proof" title={<>We measure it, including where<br />it's still not good enough.</>} lede="Real bug reports and real questions, scored on every change. The bars are shares of the whole." />
      <ul className="in three">
        {STATS.map(({ row: r, detail, says }, i) => (
          <li key={r.id} className="card"><div>
            <Cells scene={FIGURES[i]!} still={9} className="fig" label={`${pct(r.stats.ours)}%`} />
            <h3>{says}</h3>
            <p>{detail}</p>
          </div></li>
        ))}
      </ul>
    </section>
  );
}

export function Closing() {
  return (
    <section id="end" className="in cl-in" aria-labelledby="lp-end">
      <div className="card cl"><div>
        <Cells size={13} scene={mark} still={4} className="cl-field" />
        <h2 id="lp-end" className="lp-h2">Point it at your repo.<br />Ask it something hard.</h2>
        <p className="lp-sub">Free and open source. Runs without an API key.</p>
        <div className="lp-hero-cta">
          <a className="lp-btn lp-btn-solid" href="/lab">Use it on your repo</a>
          <a className="lp-btn lp-btn-ghost" href="https://github.com/charan-rathore/IntelliRAG"><i className="gh" aria-hidden="true" />Star it</a>
        </div>
      </div></div>
    </section>
  );
}
