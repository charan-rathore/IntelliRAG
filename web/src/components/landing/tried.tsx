import { TRIED } from "./tried-data";

/** Experiments that lost. An engineer trusts the numbers above more for seeing these. */
export function Tried() {
  return (
    <section id="tried" className="lp-section" aria-labelledby="lp-tried">
      <div className="lp-head">
        <h2 id="lp-tried" className="lp-h2">Good ideas we measured, then switched off.</h2>
        <p className="lp-sub">Four reasonable ideas, each measured with and without. Each made that result worse, so none of them shipped the way it was first built.</p>
      </div>
      <ol className="tr">
        {TRIED.map((t) => (
          <li key={t.idea} className="tr-row">
            <div>
              <h3>{t.idea}</h3>
              <p>{t.why}</p>
            </div>
            <div className="tr-fall" role="img" aria-label={`${t.metric}: ${t.before} before, ${t.after} after`}>
              <p>{t.metric}</p>
              <span style={{ ["--w" as string]: t.before / 100 }}><i /><b>{t.before.toFixed(1)}</b></span>
              <span className="is-after" style={{ ["--w" as string]: t.after / 100 }}><i /><b>{t.after.toFixed(1)}</b></span>
            </div>
            <p className="tr-now">{t.now} <a href={t.source}>The run</a></p>
          </li>
        ))}
      </ol>
    </section>
  );
}
