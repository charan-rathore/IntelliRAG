import { useEffect, useMemo, useRef, useState } from "react";
import { happen } from "./landing/squares/branch";
import { BUGS, type Bug } from "@/lib/practice/bugs";
import CODE from "@/lib/practice/code.json";
import { Held } from "@/components/held";
import { usePractice } from "@/components/practice-marks";
import { nextBug, numbered, talk, type Code, type Mark } from "@/lib/practice/rows";

const code = CODE as unknown as Record<string, Code>;
const LEVEL = { 1: "Start here", 2: "Two things at once", 3: "Follow it back" } as const;

/** Real bugs, shown the day before their fix. You click the line you'd change. */
export function Practice() {
  const { marks, keep } = usePractice();
  const [fresh, setFresh] = useState<string | null>(null);
  const [id, setId] = useState(BUGS[0]!.id), bug = BUGS.find((b) => b.id === id)!, top = useRef<HTMLDivElement>(null);
  useEffect(() => { const asked = new URL(window.location.href).searchParams.get("bug"); if (BUGS.some((b) => b.id === asked)) setId(asked!); }, []);
  const go = (to: string) => {
    if (marks[to]?.how === "shown") keep(to, null);
    setId(to);
    try { window.history.replaceState(window.history.state, "", `/practice?bug=${to}`); } catch { /* works without its own link */ }
    top.current?.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };
  const found = BUGS.filter((b) => marks[b.id]?.how === "found"), alone = found.filter((b) => !marks[b.id]!.hints).length;
  return (
    <div ref={top} className="prac">
      <nav className="prac-pick" aria-label="Bugs">
        {([1, 2, 3] as const).map((level) => (
          <div key={level}><span>{LEVEL[level]}</span><ol>{BUGS.filter((b) => b.level === level).map((b) => (
            <li key={b.id}><button type="button" aria-current={b.id === id || undefined} data-mark={marks[b.id]?.how} onClick={() => go(b.id)} title={b.title}><b>{b.repo.split("/")[1]}</b><em>{b.language}</em></button></li>
          ))}</ol></div>
        ))}
        <p aria-live="polite">{found.length} of {BUGS.length}{alone ? `, ${alone} unaided` : " found"}</p>
      </nav>
      <One key={`${id}-${marks[id] ? "done" : "open"}`} bug={bug} mark={marks[id]} fresh={fresh === id} keep={(m) => { setFresh(id); keep(id, m); }} next={nextBug(marks, id)} go={go} />
    </div>
  );
}

function One({ bug, mark, fresh, keep, next, go }: { bug: Bug; mark?: Mark; fresh: boolean; keep: (m: Mark | null) => void; next: string | null; go: (id: string) => void }) {
  const [hints, setHints] = useState(0), [tries, setTries] = useState<number[]>([]);
  const its = code[bug.id]!, lines = useMemo(() => numbered(bug, its), [bug, its]), quietly = useMemo(() => talk(lines), [lines]), last = tries.at(-1);
  const guess = (n: number) => {
    if (bug.at.includes(n)) { happen("merge"); return keep({ how: "found", hints, tries: tries.length + 1 }); }
    happen("error"); setTries((all) => [...all.filter((x) => x !== n), n]);
  };
  const report = `https://github.com/${bug.repo}/issues/${bug.issue}`;
  return (
    <div data-stage className="mac prac-win">
      <div className="mac-bar"><i aria-hidden="true"><b /><b /><b /></i><span className="prac-file">{bug.repo} / {bug.file.split("/").at(-1)}</span><a href={report}>Issue #{bug.issue}</a></div>
      <div className="prac-two">
        <section className="prac-say" aria-label="The bug">
          <h2>{bug.title}</h2>
          <p>{bug.report}</p>
          <pre dir="ltr">{bug.sees}</pre>
          {mark ? <Learned bug={bug} code={its} mark={mark} fresh={fresh} next={next} go={go} /> : (
            <>
              <p className="prac-ask"><b>Click the line you'd change.</b> Wrong guesses are free.</p>
              <div className="prac-talk" aria-live="polite">
                {last !== undefined && <p className="prac-no"><b>Line {last}?</b> {bug.near[last] ?? "Not that one. Try running the example above through the code, one line at a time."}</p>}
                {bug.hints.slice(0, hints).map((h, i) => <p key={h} className="prac-hint"><b>{i + 1}</b>{h}</p>)}
              </div>
              <div className="prac-do">
                {hints < 3 && <button type="button" className="pg-line" onClick={() => setHints(hints + 1)}>{hints ? "Another hint" : "Give me a hint"}</button>}
                {(hints === 3 || tries.length > 2) && <button type="button" className="prac-show" onClick={() => keep({ how: "shown", hints, tries: tries.length })}>Show me</button>}
              </div>
            </>
          )}
        </section>
        <div className="prac-code" data-done={mark ? "" : undefined} role="group" aria-label={mark ? "The fix" : "The code before the fix"}>
          {lines.map((l, i) => {
            if (!mark && l.sign === "+") return null;
            const quiet = quietly[i]!;
            return mark || quiet || l.n === null
              ? <div key={i} className="ln" data-sign={mark ? l.sign : undefined} data-quiet={quiet || undefined}><i>{l.n ?? ""}</i><code>{l.text || " "}</code></div>
              : <button key={i} type="button" className="ln" data-no={tries.includes(l.n) || undefined} onClick={() => guess(l.n!)} aria-label={`Line ${l.n}: ${l.text.trim()}`}><i>{l.n}</i><code>{l.text}</code></button>;
          })}
          <Held of="button.ln" on="code" rest={mark ? '.ln[data-sign="-"]' : undefined} />
        </div>
      </div>
    </div>
  );
}

function Learned({ bug, code: its, mark, fresh, next, go }: { bug: Bug; code: Code; mark: Mark; fresh: boolean; next: string | null; go: (id: string) => void }) {
  const head = useRef<HTMLHeadingElement>(null), name = bug.repo.split("/")[1]!;
  // On a phone the code sits below the words, so solving it brings the words back into view.
  useEffect(() => {
    const el = head.current; if (!fresh || !el) return;
    el.focus({ preventScroll: true });
    const { top, bottom } = el.getBoundingClientRect();
    if (top < 90 || bottom > window.innerHeight) window.scrollBy({ top: top - 110 });
  }, [fresh]);
  const how = mark.how === "shown" ? "Here it is. Come back to this one tomorrow."
    : mark.tries === 1 && !mark.hints ? "Found it, first try." : `Found it${mark.hints ? `, with ${mark.hints} ${mark.hints === 1 ? "hint" : "hints"}` : `, on try ${mark.tries}`}.`;
  return (
    <div className="prac-won">
      <h3 ref={head} tabIndex={-1} data-how={mark.how}>{how}</h3>
      <p>{bug.why}</p>
      <p className="prac-habit"><b>Keep this habit</b>{bug.habit}</p>
      <details><summary>The test that keeps it fixed</summary><pre dir="ltr">{its.test}</pre></details>
      <div className="prac-do">
        {next && <button type="button" className="pg-go" onClick={() => go(next)}>Next bug</button>}
        <a className="pg-line" href={`/issues?repo=${encodeURIComponent(bug.repo)}`}>Find an open one in {name}</a>
      </div>
      <p className="prac-src"><a href={`https://github.com/${bug.repo}/commit/${its.sha}`}>See the real fix</a>, merged {new Date(its.date).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}</p>
    </div>
  );
}
