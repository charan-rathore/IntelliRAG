import type { ReactNode } from "react";
import { TRAIL } from "../issue-data";
import { Cells, type Scene } from "./cells";
import { ask, free, LOOKED, ship, TAKEN, trace } from "./scenes";

/** A section's opening, on the page's rails: the title with its words under it, and one way onward on the right edge. */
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
  { title: "Pick an issue", says: `${TAKEN} of ${LOOKED} issues that looked free already had someone's fix waiting. Those are left out, and beginner issues come first.`, href: "/issues", go: "Find one", scene: free, still: 7 },
  { title: "Understand the repo", says: "Ask in plain words. You get the sentence that answers, and the line it's on.", href: "/ask", go: "Ask a repo", scene: ask, still: 6 },
  { title: "Find the bug", says: `Here, ${TRAIL.filesSearched} files became a short list, with the reason for each. Open the first one.`, href: "#issue", go: "Follow a real one", scene: trace, still: 6 },
  { title: "Ship the fix", says: "Start from a test that fails, make it pass, and send your pull request with the evidence attached.", href: "/first-contribution", go: "See the steps", scene: ship, still: 7 },
];

/** The whole job, in the order you'd do it. */
export function Journey() {
  return (
    <section id="journey" aria-labelledby="lp-journey">
      <Band id="lp-journey" title={<>From your first issue<br />to your first merge.</>} lede="New to open source, or getting ready for Summer of Code? This is the whole path, with the evidence shown at every step." />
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
