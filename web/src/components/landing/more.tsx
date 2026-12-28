import { useEffect, useState, type ReactNode } from "react";
import { Brackets } from "./squares/spine";

/** Everything past the main story, one at a time and shut until asked for. A link to anything inside opens it. */
export function More({ items }: { items: Array<{ id: string; label: string; body: ReactNode }> }) {
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    const go = () => {
      const id = decodeURIComponent(location.hash.slice(1)), at = id && document.getElementById(id), tab = at && at.closest<HTMLElement>("[data-more]")?.dataset.more;
      if (tab) { setOpen(tab); requestAnimationFrame(() => at.scrollIntoView({ block: "start" })); }
    };
    // A second click on the same link doesn't change the address, so listen for the click too.
    const click = (e: MouseEvent) => { const a = (e.target as HTMLElement).closest?.('a[href^="#"]'); if (a && a.getAttribute("href") === location.hash) go(); };
    go(); window.addEventListener("hashchange", go); document.addEventListener("click", click);
    return () => { window.removeEventListener("hashchange", go); document.removeEventListener("click", click); };
  }, []);
  return (
    <div id="more" className="more" data-open={open ?? undefined}>
      <div className="more-bar">
        <h2>Want to see inside?</h2>
        <div className="glass more-tabs" role="group" aria-label="More about IntelliRAG">
          <Brackets watch={open} />
          {items.map((t) => <button key={t.id} type="button" aria-expanded={open === t.id} aria-controls={`more-${t.id}`} data-on={open === t.id || undefined} onClick={() => setOpen(open === t.id ? null : t.id)}>{t.label}</button>)}
        </div>
      </div>
      {items.map((t) => <div key={t.id} id={`more-${t.id}`} data-more={t.id} className="more-panel" hidden={open !== t.id}>{t.body}</div>)}
    </div>
  );
}
