import { createFileRoute } from "@tanstack/react-router";
import { useState, type KeyboardEvent } from "react";
import { Branch } from "@/components/landing/squares/branch";
import { SiteBar } from "@/components/site-bar";
import { SiteFoot } from "@/components/site-foot";
import { page } from "@/lib/seo";
import { INSTALL, SHARED, TRAIL } from "@/lib/trail-example";

export const Route = createFileRoute("/trail")({
  head: () => page({
    path: "/trail",
    title: "git trail: undo any attempt, and show how you reached the fix | IntelliRAG",
    description: "Git keeps where you ended up. git trail keeps how you got there: every test run with your files as they were, undo for work you never committed, the exact lines that fixed it, and a short account for your mentor or reviewer. Free, local, one file.",
  }),
  component: Trail,
});

const REPO = "https://github.com/charan-rathore/IntelliRAG/tree/main/integrations/trail#readme", ROW = 64, SAID = { start: "guess", fail: "failed", undo: "undone", think: "note", pass: "passed", small: "checked" };

/** The path beside the steps: the wrong turn leaves it, and undo brings it back. */
function Way({ at }: { at: number }) {
  const spots = TRAIL.map((s, i) => ({ x: s.n === 3 ? 40 : 14, y: ROW / 2 + i * ROW, kind: s.kind, n: s.n }));
  return (
    <svg className="tr-way" width="56" height={ROW * TRAIL.length} aria-hidden="true">
      {spots.slice(1).map((s, i) => { const p = spots[i]!, m = (p.y + s.y) / 2; return <path key={s.n} data-off={s.n === 3 || p.n === 3 || undefined} data-on={i < at || undefined} d={`M${p.x} ${p.y}C${p.x} ${m} ${s.x} ${m} ${s.x} ${s.y}`} />; })}
      {spots.map((s, i) => <rect key={s.n} data-kind={s.kind} data-on={i <= at || undefined} x={s.x - 8} y={s.y - 8} width="16" height="16" rx="4.5" />)}
    </svg>
  );
}

function Copy({ text, name = "Copy" }: { text: string; name?: string }) {
  const [done, setDone] = useState(false);
  return <button type="button" onClick={() => void navigator.clipboard?.writeText(text).then(() => { setDone(true); window.setTimeout(() => setDone(false), 1600); }, () => {})}>{done ? "Copied" : name}</button>;
}

function Trail() {
  const [at, setAt] = useState(2), s = TRAIL[at]!;
  const move = (e: KeyboardEvent) => { const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: TRAIL.length - 1 }[e.key]; if (to === undefined || !TRAIL[to]) return; e.preventDefault(); setAt(to); document.getElementById(`tr-${to}`)?.focus(); };
  return (
    <div className="pg">
      <Branch tale="git" />
      <SiteBar at="git" action={<a className="bar-go" href="#get">Get it</a>} />
      <main className="pg-in">
        <header className="gs-head"><h1>Git keeps where you ended up. This keeps how you got there.</h1><p>git trail saves your files at every test run, before you've committed anything. Undo any attempt, see which lines fixed it, then show a mentor how you worked it out.</p></header>
        <section className="tr" aria-label="A real bug, step by step" data-stage>
          <div className="tr-steps">
            <Way at={at} />
            <div role="tablist" aria-orientation="vertical" aria-label="Steps" onKeyDown={move}>
              {TRAIL.map((x, i) => <button key={x.n} id={`tr-${i}`} role="tab" type="button" aria-selected={i === at} aria-controls="tr-panel" tabIndex={i === at ? 0 : -1} onClick={() => setAt(i)}><span>{x.title}</span><em data-kind={x.kind}>{SAID[x.kind]}</em></button>)}
            </div>
          </div>
          <div id="tr-panel" role="tabpanel" aria-labelledby={`tr-${at}`} className="tr-now">
            <pre><b>{s.typed}</b>{"\n"}{s.out}</pre>
            {s.file && <div className="tr-diff"><p>{s.file}</p><pre>{s.gone?.map((l) => <del key={l}>{l}</del>)}{s.came?.map((l) => <ins key={l}>{l}</ins>)}</pre></div>}
            <p className="tr-learn">{s.learn}</p>
            <div className="tr-go"><button type="button" className="pg-line" disabled={!at} onClick={() => setAt(at - 1)}>Back</button><button type="button" className="pg-go" disabled={at === TRAIL.length - 1} onClick={() => setAt(at + 1)}>Next step</button><small>A real bug in this site, fixed again with the trail on.</small></div>
          </div>
        </section>
        <section className="mt" id="mentors" aria-labelledby="mt-h">
          <header><h2 id="mt-h">What a mentor sees</h2><p>A finished pull request doesn't show who understood it. <code>git trail share</code> prints this, and the contributor decides where to paste it.</p></header>
          <div>
            <div className="tr-share"><h3>How I got there</h3><dl>{SHARED.lines.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></div>
            <div className="tr-share"><h3>Questions you could ask me</h3><ol>{SHARED.ask.map((q) => <li key={q}>{q}</li>)}</ol><p>Each one comes from something that happened on the trail. No AI writes them.</p></div>
          </div>
        </section>
        <section className="mt" id="get" aria-labelledby="get-h">
          <header><h2 id="get-h">Get it</h2><p>One file, no dependencies. It needs git and Node 18 or newer. On Windows, use Git Bash. If git can't find it, add ~/.local/bin to your PATH.</p></header>
          <div>
            <div className="mac"><div className="mac-bar"><span>Terminal</span><Copy text={INSTALL} /></div><pre tabIndex={0}>{INSTALL}</pre></div>
            <dl className="tr-cmds">
              <div><dt>start</dt><dd>Begin, with your guess</dd></div><div><dt>run</dt><dd>Run a test and keep the result</dd></div><div><dt>undo</dt><dd>Go back to any step</dd></div><div><dt>green</dt><dd>See the lines that fixed it</dd></div><div><dt>smallest</dt><dd>Find changes the test doesn't need</dd></div><div><dt>share</dt><dd>Print the account</dd></div>
            </dl>
          </div>
        </section>
        <section className="how" aria-labelledby="how-h">
          <h2 id="how-h">What it won't do</h2>
          <div>
            <p><b>Send anything.</b> It stays in your own copy of the repo, and an ordinary git push leaves it there. Your branch and commits aren't touched. <a href={REPO}>How it's stored</a></p>
            <p><b>Prove you wrote it.</b> Someone could stage a trail. It gives a mentor better questions, and the answers are what count.</p>
            <p><b>Judge you.</b> No score, no AI detector. Wrong turns are kept because they show how you think.</p>
          </div>
        </section>
      </main>
      <SiteFoot />
    </div>
  );
}
