import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { suggest } from "@/lib/start/start";
import type { StartAnswer } from "@/lib/start/answer";
import type { Org } from "@/lib/start/fits";
import type { Step } from "@/lib/start/guides";

/** The questions people ask, under a search box, narrowing as you type. Arrow keys move through them. */
export function useSuggestions(typed: string, choose: (question: string) => void, floor?: number) {
  const id = useId(), [open, setOpen] = useState(false), [at, setAt] = useState(-1), items = open ? suggest(typed, 6, floor) : [];
  useEffect(() => setAt(-1), [typed]);
  const pick = (q: string) => { setOpen(false); setAt(-1); choose(q); };
  return {
    box: {
      role: "combobox", "aria-expanded": items.length > 0, "aria-controls": id, "aria-autocomplete": "list", "aria-activedescendant": at >= 0 && items[at] ? `${id}-${at}` : undefined,
      onBlur: () => window.setTimeout(() => setOpen(false), 120),
      onKeyDown: (e: React.KeyboardEvent) => {
        if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setOpen(true); const n = suggest(typed, 6, floor).length; if (n) setAt((i) => (i + (e.key === "ArrowDown" ? 1 : i < 0 ? 0 : -1) + n) % n); }
        else if (e.key === "Escape") setOpen(false);
        else if (e.key === "Enter" && at >= 0 && items[at]) { e.preventDefault(); pick(items[at].q); }
      },
    } as const,
    show: () => setOpen(true), hide: () => setOpen(false),
    list: (title: string): ReactNode => items.length > 0 && (
      <div className="sug"><p id={`${id}-t`}>{title}</p>
        <ul id={id} role="listbox" aria-labelledby={`${id}-t`}>{items.map((g, i) => <li key={g.id} id={`${id}-${i}`} role="option" aria-selected={i === at} onPointerDown={(e) => { e.preventDefault(); pick(g.q); }}>{g.q}</li>)}</ul>
      </div>),
  };
}

const KNOW = ["Python", "JavaScript", "React", "Java", "C++", "Machine learning", "Android", "Rust", "Go language", "PHP", "Security", "DevOps"];
const out = (to: string) => (/^https?:/.test(to) ? { href: to, target: "_blank", rel: "noreferrer" } : { href: to });
const Go = ({ step }: { step: Step }) => <a className="pg-line" {...out(step.to)}>{step.text}</a>;

function OrgCard({ org, why, verdict }: { org: Org; why: string[]; verdict?: string }) {
  return (
    <li className="org">
      <h3>{org.name}</h3>
      <p>{org.about}</p>
      {verdict && <p className="org-say">{verdict}</p>}
      <ul>{why.map((w) => <li key={w}>{w}</li>)}</ul>
      <div className="org-go">
        {org.repo && org.people !== undefined && <a href={`/issues?${new URLSearchParams({ repo: org.repo })}`}>Find a free issue</a>}
        {org.repo && <a href={`/ask?${new URLSearchParams({ repo: org.repo, q: "How do I contribute?" })}`}>How they want help</a>}
        {org.ideas && <a {...out(org.ideas)}>Ideas page</a>}
      </div>
    </li>);
}

/** One answer: what to do, then where to do it. */
export function StartReply({ question, answer, ask }: { question: string; answer: StartAnswer; ask: (q: string) => void }) {
  const others = answer.kind === "none" ? [] : answer.also;
  return (
    <section className="reply" aria-live="polite" key={question}>
      <h2 className="sr-only">{question}</h2>
      {answer.kind === "none" && <><p className="reply-a">That isn't something we have an answer for.</p><p className="reply-src">If it's about one project, ask that project's own docs: <a href="/ask">open it here</a>.</p></>}
      {answer.kind === "unlisted" && <><p className="reply-a"><q>{answer.name}</q> isn't on Google's 2026 list under that name.</p><p className="reply-src">It may be there under a bigger organisation, so search <a {...out("https://summerofcode.withgoogle.com/archive/2026/organizations")}>Google's list</a>. The 2027 one comes out on 18 February. Work you do there still counts as experience.</p></>}
      {answer.kind === "which" && <p className="reply-a">Which of these is closest?</p>}
      {answer.kind === "org" && <ul className="orgs" data-n={Math.min(3, answer.orgs.length)}>{answer.orgs.map((o) => <OrgCard key={o.org.slug} org={o.org} why={o.why} verdict={o.verdict} />)}</ul>}
      {answer.kind === "guide" && <>
        <p className="reply-a">{answer.say}</p>
        {answer.guide.from && <p className="reply-src">From <a {...out(answer.guide.from.url)}>{answer.guide.from.text}</a></p>}
        {answer.askSkills && <div className="know"><h3>What do you know a little of?</h3><div>{KNOW.map((k) => <button key={k} type="button" onClick={() => ask(`Which project should I choose if I know ${k}?`)}>{k}</button>)}</div></div>}
        {answer.fits.length > 0 && <><ul className="orgs" data-n={answer.fits.length}>{answer.fits.map((f) => <OrgCard key={f.org.slug} org={f.org} why={f.why} />)}</ul><p className="reply-src">Counted on GitHub on 25 December 2026. It shows how well the work suits you, not your chances.</p></>}
        <div className="reply-do">{answer.guide.next.filter((s) => !(answer.guide.fits && s.to.includes("Which+project"))).map((s) => <Go key={s.text} step={s} />)}</div>
      </>}
      {others.length > 0 && <div className="reply-also">{answer.kind !== "which" && <h3>Or did you mean</h3>}<ul>{others.map((g) => <li key={g.id}><button type="button" onClick={() => ask(g.q)}>{g.q}</button></li>)}</ul></div>}
    </section>);
}

/** The box on the newcomers' page. The question lives in the address, so an answer can be sent to a friend. */
export function StartBox() {
  const [typed, setTyped] = useState(""), [shown, setShown] = useState<{ question: string; answer: StartAnswer } | null>(null), input = useRef<HTMLInputElement>(null), top = useRef<HTMLDivElement>(null);
  const ask = async (q: string, push = true) => {
    const question = q.trim().slice(0, 300); if (!question) return input.current?.focus();
    const { answerStart } = await import("@/lib/start/answer");
    setTyped(question); setShown({ question, answer: answerStart(question) });
    if (push) { try { window.history.pushState(window.history.state, "", `?${new URLSearchParams({ q: question })}`); } catch { /* the answer still shows */ } }
  };
  const s = useSuggestions(shown?.question === typed ? "" : typed, (q) => void ask(q));
  useEffect(() => {
    const read = () => { const q = new URL(window.location.href).searchParams.get("q"); if (q) void ask(q, false); else { setShown(null); setTyped(""); } };
    read(); window.addEventListener("popstate", read); return () => window.removeEventListener("popstate", read);
  }, []);
  return (
    <div className="startbox" ref={top} onClick={(e) => {
      // Links to another question on this page answer here instead of loading it again.
      const a = (e.target as HTMLElement).closest("a"); if (!a || e.metaKey || e.ctrlKey) return;
      const u = new URL(a.href), q = u.pathname === window.location.pathname && !u.hash ? u.searchParams.get("q") : null;
      if (q) { e.preventDefault(); void ask(q); top.current?.scrollIntoView({ block: "start", behavior: "smooth" }); }
    }}>
      <form role="search" onSubmit={(e) => { e.preventDefault(); s.hide(); void ask(typed); }}>
        <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="9" cy="9" r="5.2" /><path d="m13 13 4 4" /></svg>
        <label htmlFor="start-q" className="sr-only">Ask anything about getting started</label>
        <input id="start-q" ref={input} value={typed} autoComplete="off" placeholder="Ask how to get started" maxLength={300} {...s.box} onFocus={s.show} onChange={(e) => { setTyped(e.target.value); s.show(); }} />
        <button type="submit" className="pg-go">Ask</button>
        {s.list(typed && shown?.question !== typed ? "People also ask" : "What people ask first")}
      </form>
      {shown && <StartReply question={shown.question} answer={shown.answer} ask={(q) => void ask(q)} />}
    </div>);
}
