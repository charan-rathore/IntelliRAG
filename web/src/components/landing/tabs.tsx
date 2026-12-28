import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { EXAMPLE } from "@/lib/check-example";
import { HERO_RUNS } from "./hero-data";
import { TRAIL } from "./issue-data";
import { LOOKED, TAKEN } from "./squares/scenes";

const run = HERO_RUNS[0]!, line = run.view.find((l) => l.hit)!.n, base = (p: string) => p.split("/").pop()!;
/** The tabs a first fix usually leaves open, and what comes back in place of each. Every answer is from a real run. */
/** A square for each thing looked at. The dark ones dropped out. */
const Squares = ({ of, out, few }: { of: number; out: (i: number) => boolean; few?: boolean }) => <div className="tb-sq" data-few={few || undefined}>{Array.from({ length: of }, (_, i) => <i key={i} data-out={out(i) || undefined} style={{ "--i": i } as CSSProperties} />)}</div>;
const Peek = ({ name, rows, hit }: { name: string; rows: Array<[string | number, string]>; hit?: number | string }) => <div className="jn-code"><header><i className="gh" /><span>{name}</span></header><pre>{rows.map(([n, t], i) => <code key={i} data-hit={n === hit || undefined}><b>{n}</b>{t || " "}{"\n"}</code>)}</pre></div>;
const wrong = EXAMPLE.marks.filter((m) => m.verdict === "missing"), judged = EXAMPLE.marks.filter((m) => m.verdict !== "unsure");
const near = run.view.filter((l) => Math.abs(l.n - line) < 4).map((l): [number, string] => [l.n, l.text]);
const PEEK: ReactNode[] = [
  <Squares of={LOOKED} out={(i) => (i * 29) % LOOKED < TAKEN} />,
  <Squares of={LOOKED} out={(i) => (i * 29) % LOOKED >= TAKEN} />,
  <Peek name={run.file} rows={near} hit={line} />,
  <Peek name={`the report, #${TRAIL.number}`} rows={TRAIL.commands.map((c) => ["$", c])} />,
  <Peek name={`${TRAIL.filesSearched} files, in this order`} rows={TRAIL.leads.map((l, i) => [i + 1, l.path])} hit={1} />,
  <><Squares of={judged.length} few out={(i) => judged[i]!.verdict === "missing"} /><ul className="tb-names">{wrong.map((m) => <li key={m.at[0]}>{m.text}</li>)}</ul></>,
  <Peek name="testing/" rows={[["", "test_threadexception.py"], ["✓", base(TRAIL.testFile!)], ["", "test_unittest.py"]]} hit="✓" />,
];
const TABS: Array<{ tab: string; asks: string; got: string; how: string; href: string }> = [
  { tab: "Issues", asks: "Which of these can I actually take?", got: `${LOOKED - TAKEN} of ${LOOKED} were free`, how: `The other ${TAKEN} looked free and already had a fix waiting. That's across 16 projects.`, href: "/issues" },
  { tab: "Pull requests", asks: "Is somebody already on it?", got: "Checked before you see it", how: "Up to 100 open pull requests a project, read for the issue they mention.", href: "/issues" },
  { tab: "README", asks: "Is it supposed to do that?", got: `Line ${line}, quoted`, how: `“${run.question}” p-queue's own README answers it, ${run.lines.toLocaleString("en-US")} lines in.`, href: "/ask" },
  { tab: "The bug report", asks: "How do I make it break?", got: `${TRAIL.commands.length} commands to paste`, how: "Lifted from the report as written, with what's missing listed as missing.", href: "#issue" },
  { tab: "Code search", asks: "Which file is it?", got: base(TRAIL.leads[0]!.path), how: `First of ${TRAIL.filesSearched} files in pytest. The merged fix changed that same file.`, href: "#issue" },
  { tab: "An AI chat", asks: "Did it make that function up?", got: "15 of 20 names were real", how: "We asked an AI about Ollama from memory, then looked up everything it named.", href: "/check" },
  { tab: "tests/", asks: "Where does my test go?", got: base(TRAIL.testFile!), how: "It already exists, so the failing test goes there first.", href: "#issue" },
];
const raw = TRAIL.fix.hunk.filter((l) => !l.startsWith("+")).slice(2, 9), indent = Math.min(...raw.filter((l) => l.slice(1).trim()).map((l) => l.slice(1).search(/\S/)));
const CODE = raw.map((l) => ({ text: l.slice(1 + indent), cut: l.startsWith("-") }));
const HOLD = 2300;

/** Eight tabs, closing one at a time as each question is answered, until only the editor is left. */
export function EightTabs() {
  const root = useRef<HTMLElement>(null), [at, setAt] = useState(0), [play, setPlay] = useState(false), done = at >= TABS.length;
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return setAt(TABS.length);
    const io = new IntersectionObserver(([e]) => setPlay(e!.isIntersecting), { threshold: 0.45 });
    io.observe(root.current!); return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (!play || done) return;
    const id = window.setTimeout(() => setAt((n) => n + 1), HOLD);
    return () => window.clearTimeout(id);
  }, [play, at, done]);
  const next = useCallback(() => setAt((n) => (n >= TABS.length ? 0 : n + 1)), []);
  const now = TABS[at];
  return (
    <section id="tabs" ref={root} aria-labelledby="lp-tabs">
      <header className="band"><div>
        <h2 id="lp-tabs" className="lp-h2">Eight tabs to fix one bug.<br />Keep the one that's fun.</h2>
        <p className="lp-sub">Your first fix is mostly looking things up. We do the looking up, and show you where we looked.</p>
      </div><button type="button" className="lp-btn lp-btn-line" onClick={next}>{done ? "Open them all again" : "Close this tab"}</button></header>
      <div className="in">
        <div className="win tb" data-done={done || undefined}>
          <div className="win-bar tb-bar"><i className="win-lights" aria-hidden="true"><b /><b /><b /></i>
            <ul aria-hidden="true">{TABS.map((t, i) => <li key={t.tab} data-shut={i < at || undefined} data-on={i === at || undefined}><span>{t.tab}</span></li>)}<li data-on={done || undefined} data-editor=""><span>{base(TRAIL.leads[0]!.path)}</span></li></ul>
          </div>
          <div className="tb-page">
            <div className="tb-now" aria-hidden="true" key={at}>
              {now ? <><p>{now.asks}</p><strong>{now.got}</strong><span>{now.how}</span><div className="tb-peek">{PEEK[at]}</div></>
                : <><p>Just this one left.</p><pre>{CODE.map((l, i) => <code key={i} data-cut={l.cut || undefined}>{l.text || " "}{l.cut ? <i /> : null}{"\n"}</code>)}</pre><span>This line in pytest is the bug. Writing the fix is yours, or your agent's.</span></>}
            </div>
            <ol className="tb-got">{TABS.map((t, i) => <li key={t.tab} data-in={i < at || undefined}><i aria-hidden="true" /><a href={t.href}><span>{t.asks}</span> <b>{t.got}</b></a></li>)}</ol>
          </div>
        </div>
      </div>
    </section>
  );
}
