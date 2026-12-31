import { useEffect, useRef, type ReactNode } from "react";
import { LogoMark } from "@/components/brand/logo-mark";
import { Going } from "@/components/going";
import { Wordmark } from "@/components/brand/wordmark";

export type SitePage = "home" | "check" | "ask" | "practice" | "issues" | "first" | "review" | "git" | "safety" | "connect";
type Page = { id: SitePage; href: string; label: string; short: string; step?: number };
/** The three things people come to do, in the order they do them. */
const PAGES: Page[] = [
  { id: "home", href: "/", label: "Home", short: "Home" },
  { id: "issues", href: "/issues", label: "Find an issue", short: "Find", step: 1 },
  { id: "ask", href: "/ask", label: "Ask the repo", short: "Ask", step: 2 },
  { id: "review", href: "/review", label: "Check the fix", short: "Check", step: 3 },
];
/** For when you're learning, not doing. Kept together so they don't stand in the way of the three above. */
const LEARN: Array<{ id: SitePage; href: string; label: string; what: string }> = [
  { id: "first", href: "/first-contribution", label: "Your first pull request", what: "Every step, with the commands filled in" },
  { id: "practice", href: "/practice", label: "Practise on real bugs", what: "Find the broken line in twelve of them" },
  { id: "git", href: "/git", label: "Learn git", what: "Type a command, watch the branch move" },
  { id: "check", href: "/check", label: "Check an AI's answer", what: "See which files and functions it made up" },
];
const ADD: Page = { id: "connect", href: "/connect", label: "Add to your AI", short: "Add to AI" };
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
    const over = (e: Event) => { const a = (e.target as HTMLElement).closest<HTMLElement>(".sw > a, .sw-more > summary"); if (a) to(a); };
    home();
    const ro = new ResizeObserver(home); ro.observe(el);
    el.addEventListener("pointerover", over); el.addEventListener("focusin", over);
    el.addEventListener("pointerleave", home); el.addEventListener("focusout", home);
    // A menu closes when you press anywhere else, or Escape.
    const menu = el.querySelector("details")!, shut = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === "Escape" : !menu.contains(e.target as Node)) { if (menu.open && e instanceof KeyboardEvent) menu.querySelector("summary")!.focus(); menu.open = false; } };
    document.addEventListener("pointerdown", shut); document.addEventListener("keydown", shut);
    return () => { document.removeEventListener("pointerdown", shut); document.removeEventListener("keydown", shut); ro.disconnect(); el.removeEventListener("pointerover", over); el.removeEventListener("focusin", over); el.removeEventListener("pointerleave", home); el.removeEventListener("focusout", home); };
  }, [at]);
  const learning = LEARN.some((p) => p.id === at);
  const link = (p: Page) => <a key={p.id} href={p.href} aria-current={p.id === at ? "page" : undefined}>{p.step && <i aria-hidden="true">{p.step}</i>}<span className="sw-long">{p.label}</span><span className="sw-short">{p.short}</span></a>;
  return (
    <nav ref={row} className="sw" aria-label="Main">
      <i ref={brackets} className="sw-brk" aria-hidden="true" />
      {PAGES.map(link)}
      <details className="sw-more">
        <summary aria-current={learning ? "page" : undefined}>Learn<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.500 6 7.500l3-3" /></svg></summary>
        <ul>{LEARN.map((p) => <li key={p.id}><a href={p.href} aria-current={p.id === at ? "page" : undefined}><b>{p.label}</b><span>{p.what}</span></a></li>)}</ul>
      </details>
      {link(ADD)}
    </nav>
  );
}

/** The bar on every page that isn't the lab itself. */
export function SiteBar({ at, action }: { at: SitePage; action?: ReactNode }) {
  return (<>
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
    <Going at={at} />
  </>);
}
