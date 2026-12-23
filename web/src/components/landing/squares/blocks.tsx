import type { ReactNode } from "react";
import { TRAIL } from "../issue-data";
import { Cells, type Scene } from "./cells";
import { ask, no, ship, trace } from "./scenes";

/** A section's opening, on the page's rails: title left, one way onward right. */
export function Band({ id, title, lede, more }: { id: string; title: ReactNode; lede?: ReactNode; more?: { href: string; label: string } }) {
  return (
    <header className="band">
      <div>
        <h2 id={id} className="lp-h2">{title}</h2>
        {lede && <p className="lp-sub">{lede}</p>}
      </div>
      {more && <a className="lp-btn lp-btn-line" href={more.href}>{more.label}</a>}
    </header>
  );
}

/** The product, in a window. */
export function Win({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="win">
      <div className="win-bar"><i className="win-lights" aria-hidden="true"><b /><b /><b /></i><span>{title}</span></div>
      {children}
    </div>
  );
}

const STEPS: Array<{ title: string; says: string; href: string; go: string; scene: Scene; still: number }> = [
  { title: "Understand it", says: "Ask in plain words. You get the sentence that answers, and the line it's on.", href: "/lab", go: "Ask a repo", scene: ask, still: 6 },
  { title: "Find the bug", says: `Paste a bug report. ${TRAIL.filesSearched} files become a short list, with the reason for each.`, href: "/issues", go: "Trace a bug", scene: trace, still: 6 },
  { title: "Ship the fix", says: "Start from a test that fails, make it pass, and send your pull request with the evidence attached.", href: "#issue", go: "Follow a real one", scene: ship, still: 7 },
  { title: "Trust the answer", says: "If the repo doesn't say, it tells you so. A plain no beats a confident guess.", href: "#code", go: "See how", scene: no, still: 7 },
];

/** The whole job, in the order you'd do it. */
export function Journey() {
  return (
    <section id="journey" aria-labelledby="lp-journey">
      <Band id="lp-journey" title={<>From your first question<br />to the merged fix.</>} lede="One tool for the whole visit to an unfamiliar repo, and it shows its evidence at every step." />
      <ul className="in two">
        {STEPS.map((s) => (
          <li key={s.title} className="card"><div>
            <div className="card-top"><h3>{s.title}</h3><a className="lp-btn lp-btn-line" href={s.href}>{s.go}</a></div>
            <p>{s.says}</p>
            <div className="screen"><Cells scene={s.scene} still={s.still} /></div>
          </div></li>
        ))}
      </ul>
    </section>
  );
}
