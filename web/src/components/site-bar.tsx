import { useEffect, useRef, type ReactNode } from "react";
import { LogoMark } from "@/components/brand/logo-mark";
import { Wordmark } from "@/components/brand/wordmark";

export type SitePage = "home" | "check" | "ask" | "practice" | "issues" | "first" | "review" | "git" | "safety";
const PAGES: Array<{ id: SitePage; href: string; label: string; short: string }> = [
  { id: "home", href: "/", label: "Home", short: "Home" },
  { id: "ask", href: "/ask", label: "Ask a repo", short: "Ask" },
  { id: "check", href: "/check", label: "Check an answer", short: "Check" },
  { id: "git", href: "/git", label: "Learn git", short: "Git" },
  { id: "practice", href: "/practice", label: "Practice", short: "Practice" },
  { id: "issues", href: "/issues", label: "Find an issue", short: "Issues" },
  { id: "first", href: "/first-contribution", label: "First PR", short: "First PR" },
  { id: "review", href: "/review", label: "Review a PR", short: "Review" },
];
const REPO = "https://github.com/charan-rathore/IntelliRAG";

/**
 * Where you are, held in the logo's own brackets. They slide to whatever you
 * point at and come back when you leave. The leading bracket is quicker than
 * the trailing one, which is what makes the pair stretch.
 */
export function SiteSwitch({ at }: { at: SitePage }) {
  const row = useRef<HTMLElement>(null), brackets = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = row.current!, win = brackets.current!;
    let was = -1;
    const to = (a: HTMLElement | null) => {
      // On a phone the home page has no place in the row, so there is nothing to hold.
      if (!a?.offsetWidth) { delete win.dataset.ready; return; }
      const l = a.offsetLeft, r = el.clientWidth - l - a.offsetWidth;
      win.dataset.dir = l >= was ? "on" : "back";
      win.style.setProperty("--l", `${l}px`); win.style.setProperty("--r", `${r}px`); requestAnimationFrame(() => { win.dataset.ready = ""; });
      was = l;
    };
    const home = () => to(el.querySelector<HTMLElement>("[aria-current]"));
    const over = (e: Event) => { const a = (e.target as HTMLElement).closest("a"); if (a) to(a); };
    home();
    // On a phone the row is wider than the screen, so it opens at the page you're on.
    const now = el.querySelector<HTMLElement>("[aria-current]"); if (now && el.scrollWidth > el.clientWidth) el.scrollLeft = now.offsetLeft - (el.clientWidth - now.offsetWidth) / 2;
    const ro = new ResizeObserver(home); ro.observe(el);
    el.addEventListener("pointerover", over); el.addEventListener("focusin", over);
    el.addEventListener("pointerleave", home); el.addEventListener("focusout", home);
    return () => { ro.disconnect(); el.removeEventListener("pointerover", over); el.removeEventListener("focusin", over); el.removeEventListener("pointerleave", home); el.removeEventListener("focusout", home); };
  }, [at]);
  return (
    <nav ref={row} className="sw" aria-label="Main">
      <i ref={brackets} className="sw-brk" aria-hidden="true" />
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
