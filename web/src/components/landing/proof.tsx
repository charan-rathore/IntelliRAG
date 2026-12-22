import { EVALS } from "./evals-data";
import { REAL_QUESTIONS } from "./hero-data";
import { useEffect, useState } from "react";
import { readmeOf } from "@/lib/landing-repo";
import { LineField } from "./line-field";

const row = (id: string) => EVALS.find((e) => e.id === id)!;
/** Three results from the runs in eval/, before and after, in words anyone can follow. */
const STATS = [
  { row: row("issues-top1"), base: "text match", says: "finds the right file first, on 170 real bug reports" },
  { row: row("follow-ups"), base: "no memory", says: "finds everything a follow‑up question needs" },
  { row: { id: "real", stats: { base: REAL_QUESTIONS.before / REAL_QUESTIONS.n, ours: REAL_QUESTIONS.right / REAL_QUESTIONS.n } }, base: "before the new gate", says: `of ${REAL_QUESTIONS.n} questions strangers asked on GitHub, answered or refused correctly` },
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
  const [doc, setDoc] = useState<string | null>(null);
  useEffect(() => { readmeOf("redis/node-redis").then((d) => setDoc(d?.text ?? null), () => {}); }, []);
  return (
    <section className="cl">
      <LineField text={doc} hits={[]} stage="idle" />
      <h2 className="lp-h1">Point it at your repo.<br />Ask it something hard.</h2>
      <div className="lp-hero-cta">
        <a className="lp-btn lp-btn-solid" href="/lab">Try it on code</a>
        <a className="lp-btn lp-btn-ghost" href="https://github.com/charan-rathore/IntelliRAG"><i className="gh" aria-hidden="true" />Star it</a>
      </div>
    </section>
  );
}
