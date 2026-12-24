import { useEffect, useRef, type ReactNode } from "react";
import { LogoMark } from "@/components/brand/logo-mark";
import { Wordmark } from "@/components/brand/wordmark";

export type SitePage = "home" | "check" | "ask" | "issues" | "first";
const PAGES: Array<{ id: SitePage; href: string; label: string; short: string }> = [
  { id: "home", href: "/", label: "Overview", short: "Home" },
  { id: "check", href: "/check", label: "Check an answer", short: "Check" },
  { id: "ask", href: "/ask", label: "Ask a repo", short: "Ask" },
  { id: "issues", href: "/issues", label: "Find an issue", short: "Issues" },
  { id: "first", href: "/first-contribution", label: "First pull request", short: "First PR" },
];
const REPO = "https://github.com/charan-rathore/IntelliRAG";

/**
 * Where you are, as a window onto a contribution graph. The graph runs behind
 * the whole switch and never moves; the window slides over it, so squares light
 * as it arrives and go out as it leaves. The leading edge is quicker than the
 * trailing one, which is what makes it stretch.
 */
export function SiteSwitch({ at }: { at: SitePage }) {
  const row = useRef<HTMLElement>(null), pane = useRef<HTMLElement>(null), lens = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = row.current!, wins = [pane.current!, lens.current!];
    let was = -1;
    const to = (a: HTMLElement | null) => {
      if (!a) return;
      const l = a.offsetLeft, r = el.clientWidth - l - a.offsetWidth;
      for (const win of wins) {
        win.dataset.dir = l >= was ? "on" : "back";
        win.style.setProperty("--l", `${l}px`); win.style.setProperty("--r", `${r}px`); requestAnimationFrame(() => { win.dataset.ready = ""; });
      }
      was = l;
    };
    const home = () => to(el.querySelector<HTMLElement>("[aria-current]"));
    const over = (e: Event) => { const a = (e.target as HTMLElement).closest("a"); if (a) to(a); };
    home();
    const ro = new ResizeObserver(home); ro.observe(el);
    el.addEventListener("pointerover", over); el.addEventListener("focusin", over);
    el.addEventListener("pointerleave", home); el.addEventListener("focusout", home);
    return () => { ro.disconnect(); el.removeEventListener("pointerover", over); el.removeEventListener("focusin", over); el.removeEventListener("pointerleave", home); el.removeEventListener("focusout", home); };
  }, [at]);
  return (
    <nav ref={row} className="sw" aria-label="Main">
      <i ref={pane} className="sw-pane" aria-hidden="true" />
      <i ref={lens} className="sw-lens" aria-hidden="true" />
      {PAGES.map((p) => (
        <a key={p.id} href={p.href} aria-current={p.id === at ? "page" : undefined}>
          <span className="sw-long">{p.label}</span><span className="sw-short">{p.short}</span>
        </a>
      ))}
    </nav>
  );
}

/** The bar on every page that isn't the lab itself. */
export function SiteBar({ at, action }: { at: SitePage; action?: ReactNode }) {
  return (
    <header className="bar-wrap">
      <div className="bar glass">
        <a href="/" className="bar-brand" aria-label="IntelliRAG home"><LogoMark className="bar-mark" /><Wordmark /></a>
        <SiteSwitch at={at} />
        <div className="bar-end">
          <a className="bar-star" href={REPO} aria-label="Star IntelliRAG on GitHub"><i className="gh" aria-hidden="true" /><span>Star</span></a>
          {action}
        </div>
      </div>
    </header>
  );
}
