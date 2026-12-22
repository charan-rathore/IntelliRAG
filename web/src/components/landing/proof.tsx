import { EVALS } from "./evals-data";
import { LineField } from "./line-field";

const row = (id: string) => EVALS.find((e) => e.id === id)!;
/** Three results from the runs in eval/, before and after, in words anyone can follow. */
const STATS = [
  { row: row("issues-top1"), base: "text match", says: "finds the right file first, on 170 real bug reports" },
  { row: row("follow-ups"), base: "no memory", says: "finds everything a follow‑up question needs" },
  { row: row("refusals-hard"), base: "plain search", says: "of 24 trick questions refused, because the document can't answer them" },
];
const pct = (x: number) => Math.round(x * 100);

export function Proof() {
  return (
    <section id="results" className="pf" aria-labelledby="lp-proof">
      <h2 id="lp-proof" className="lp-h2">We measure it. Including where it's still not good enough.</h2>
      <ul>
        {STATS.map(({ row: r, base, says }) => (
          <li key={r.id}>
            <p className="pf-n">{pct(r.stats.ours)}<small>%</small></p>
            <div className="pf-bar" role="img" aria-label={`${base} ${pct(r.stats.base)}%, IntelliRAG ${pct(r.stats.ours)}%`}>
              <i style={{ width: `${pct(r.stats.ours)}%` }} /><b style={{ left: `${pct(r.stats.base)}%` }}><span>{base} {pct(r.stats.base)}%</span></b>
            </div>
            <p>{says}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Closing() {
  return (
    <section className="cl">
      <LineField clear={0.5} seed={4} />
      <h2 className="lp-h1">Stop guessing.<br /><span className="hl">Show me the line.</span></h2>
      <div className="lp-hero-cta">
        <a className="lp-btn lp-btn-solid" href="/lab">Try it on code</a>
        <a className="lp-btn lp-btn-ghost" href="https://github.com/charan-rathore/IntelliRAG">Star it on GitHub</a>
      </div>
    </section>
  );
}
