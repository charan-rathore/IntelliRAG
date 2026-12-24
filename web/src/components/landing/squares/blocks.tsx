import type { ReactNode } from "react";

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
