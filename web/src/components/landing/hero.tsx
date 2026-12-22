import { useCallback, useEffect, useRef, useState, type DragEvent, type PointerEvent } from "react";
import type { AskResult, FileLine } from "@/lib/landing-ask";
import { consoleTarget } from "@/lib/landing-intent";
import { GitLanes } from "./git-lanes";
import { HERO_RUNS, type HeroRun } from "./hero-data";
import { TRAIL } from "./issue-data";

export type AskStage = "idle" | "reading" | "found" | "refused";
type Shown = { question: string; repo: string; file: string; lines: number; ms: number | null; issue?: { n: number; url: string }; view: FileLine[] } & AskResult;
type Mode = "repo" | "bug" | "own";

const MODES: Array<{ id: Mode; label: string; icon: string }> = [
  { id: "repo", label: "Ask a repo", icon: "M4 4.5A1.5 1.5 0 0 1 5.500 3H12v10H5.500A1.500 1.500 0 0 0 4 14.500zM4 14.500A1.500 1.500 0 0 1 5.500 13H12" },
  { id: "bug", label: "Trace a bug", icon: "M5.500 6.500a2.500 2.500 0 0 1 5 0M5 7h6v3a3 3 0 0 1-6 0zM8 7v6M2.500 8.500H5M11 8.500h2.500M3 13l2.200-1.700M13 13l-2.200-1.700M3.500 4.500 5.300 7M12.500 4.500 10.700 7" },
  { id: "own", label: "Your own file", icon: "M8 10.500V3M5 5.800 8 2.800l3 3M3 10v2.500A1.500 1.500 0 0 0 4.500 14h7a1.500 1.500 0 0 0 1.500-1.500V10" },
];
const REPOS = ["p-queue", "node-redis"] as const;
const READ_MS = 900, HOLD_MS = 5600, TYPE_MS = 38;
const shown = (r: HeroRun): Shown => ({ ...r, ms: null, issue: { n: r.issue, url: r.url } });
const bare = (s: string) => s.replace(/\*\*|`|\\$/g, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The bug the issue section below follows in full: the first lead, and the line its merged fix changed. */
const BUG = {
  question: TRAIL.title.map((t) => t.text).join(""),
  path: TRAIL.leads[0]!.path,
  view: TRAIL.fix.hunk.filter((l) => !l.startsWith("+")).map((l, n): FileLine => ({ n, text: l.slice(1), ...(l.startsWith("-") ? { hit: true as const } : {}) })),
};

/**
 * One box. Ask a real repo a real question from its issue tracker, trace a
 * bug report to a file, or drop in a file of your own. Until someone touches
 * it, it asks for itself; after that it's theirs, and it answers in the
 * browser with the engine the product runs (lib/landing-ask.ts).
 */
export function Hero() {
  const [mode, setMode] = useState<Mode>("repo");
  const [repo, setRepo] = useState<string>(REPOS[0]);
  const [stage, setStage] = useState<AskStage>("found");
  const [result, setResult] = useState<Shown | null>(shown(HERO_RUNS[0]!));
  const [typed, setTyped] = useState(HERO_RUNS[0]!.question);
  const [value, setValue] = useState("");
  const [own, setOwn] = useState<{ name: string; text: string } | null>(null);
  const [over, setOver] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [turn, setTurn] = useState(0);
  const [asked, setAsked] = useState(0);
  const card = useRef<HTMLDivElement>(null), form = useRef<HTMLFormElement>(null), input = useRef<HTMLInputElement>(null), pickFile = useRef<HTMLInputElement>(null);
  const theirs = useRef(false), ticket = useRef(0);
  const takeOver = useCallback(() => { theirs.current = true; setPlaying(false); }, []);

  useEffect(() => {
    if (calm()) return;
    const id = window.setTimeout(() => { if (!theirs.current) setPlaying(true); }, 3200);
    return () => window.clearTimeout(id);
  }, []);
  // The replay: type the next real issue, read, answer, hold.
  useEffect(() => {
    if (!playing) return;
    const next = HERO_RUNS[(turn + 1) % HERO_RUNS.length]!;
    const done = stage === "found" || stage === "refused";
    const id = window.setTimeout(() => {
      if (document.hidden) { setTurn((n) => n); return; }
      if (done) { setStage("idle"); setTyped(""); setRepo(next.repo); }
      else if (stage === "idle" && typed.length < next.question.length) setTyped(next.question.slice(0, typed.length + 1));
      else if (stage === "idle") { setResult(shown(next)); setStage("reading"); setAsked((n) => n + 1); }
      else { setStage(next.outcome); setTurn((n) => n + 1); }
    }, done ? HOLD_MS : stage === "reading" ? READ_MS : typed.length === 0 ? 420 : typed.length < next.question.length ? TYPE_MS : 420);
    return () => window.clearTimeout(id);
  }, [playing, stage, typed, turn]);

  const settle = useCallback((r: Shown, wait = READ_MS) => {
    const mine = ++ticket.current;
    setResult(r); setAsked((n) => n + 1); setStage("reading");
    window.setTimeout(() => { if (ticket.current === mine) setStage(r.outcome); }, calm() ? 0 : wait);
  }, []);
  const ask = useCallback(async (text: string, from = repo) => {
    const q = text.trim();
    takeOver();
    if (mode === "own" && !own) return pickFile.current?.click();
    if (!q) return input.current?.focus();
    setValue(q);
    const known = mode === "repo" && HERO_RUNS.find((r) => r.repo === from && r.question === q);
    if (known) return settle(shown(known));
    const mine = ++ticket.current;
    setStage("reading"); setAsked((n) => n + 1);
    const [{ askDocument, windowOn }, source] = await Promise.all([import("@/lib/landing-ask"), mode === "own" ? own!.text : fetch(`/sources/${from}.md`).then((r) => r.text())]);
    if (ticket.current !== mine) return;
    const t0 = performance.now(), r = askDocument(source, q), ms = performance.now() - t0;
    settle({ ...r, question: q, repo: mode === "own" ? "" : from, file: mode === "own" ? own!.name : HERO_RUNS.find((x) => x.repo === from)!.file, lines: source.split("\n").length, ms, view: windowOn(source, r.quotes) }, 520);
  }, [mode, own, repo, settle, takeOver]);

  const load = async (f: File | undefined) => {
    if (!f) return;
    takeOver(); setMode("own");
    const text = f.size > 1_000_000 ? "" : (await f.text()).replace(/\r\n?/g, "\n");
    if (!text.trim() || text.includes("\u0000")) { setOwn(null); setResult(null); setStage("idle"); setValue(""); input.current?.focus(); return; }
    setOwn({ name: f.name, text }); setValue(""); setResult(null); setStage("idle"); input.current?.focus();
  };
  const switchTo = (m: Mode) => {
    takeOver(); ticket.current++; setMode(m); setValue(""); setTyped("");
    if (m === "repo") { setResult(shown(HERO_RUNS.find((r) => r.repo === repo)!)); setTyped(HERO_RUNS.find((r) => r.repo === repo)!.question); setStage("found"); }
    else { setResult(null); setStage("idle"); }
  };
  const light = (e: PointerEvent) => { const b = card.current!.getBoundingClientRect(); card.current!.style.setProperty("--mx", `${e.clientX - b.left}px`); card.current!.style.setProperty("--my", `${e.clientY - b.top}px`); };
  const submit = () => {
    if (mode !== "bug") return void ask(value || (playing || !theirs.current ? result?.question ?? typed : ""));
    takeOver();
    if (value.trim() && value.trim() !== BUG.question) window.location.assign(consoleTarget("issue", value));
    else { setValue(BUG.question); settle({ outcome: "found", quotes: [{ heading: null, text: `Start in ${BUG.path}` }], absent: [], sections: 0, question: BUG.question, repo: "pytest", file: BUG.path, lines: 0, ms: null, issue: { n: TRAIL.number, url: TRAIL.url }, view: BUG.view }, 1200); }
  };
  const hint = mode === "bug" ? "Paste an error or a bug report" : mode === "own" ? (own ? `Ask ${own.name} anything` : "Drop a README, notes or a spec here") : typed || " ";
  const busy = stage === "reading";

  return (
    <section className="lp-hero" aria-labelledby="lp-title">
      <GitLanes box={form} stage={stage} pick={stage === "found" && result?.quotes.length ? asked * 7 + 4 : null} />
      <h1 id="lp-title" className="lp-h1">Ask your repo.<br /><span className="lp-lit">Get the line that proves it.</span></h1>
      <p className="lp-lede">Answers from your code, docs and issues, each one pinned to the line it came from. Not in there? It tells you.</p>

      <div
        ref={card} className="ask" data-stage={stage} data-mode={mode} data-over={over || undefined}
        onPointerMove={light}
        onDragOver={(e: DragEvent) => { e.preventDefault(); setOver(true); }}
        onDragLeave={(e: DragEvent) => { if (!card.current!.contains(e.relatedTarget as Node)) setOver(false); }}
        onDrop={(e: DragEvent) => { e.preventDefault(); setOver(false); void load(e.dataTransfer.files[0]); }}
      >
        <i className="ask-glow" aria-hidden="true" /><i className="ask-edge" aria-hidden="true" />
        <form ref={form} onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <div className="ask-modes" role="tablist" aria-label="What do you want to do?" style={{ ["--at" as string]: MODES.findIndex((m) => m.id === mode) }}>
            <i aria-hidden="true" />
            {MODES.map((m) => (
              <button key={m.id} type="button" role="tab" aria-selected={m.id === mode} onClick={() => switchTo(m.id)}>
                <svg viewBox="0 0 16 16" aria-hidden="true"><path d={m.icon} /></svg>{m.label}
              </button>
            ))}
          </div>
          <div className="ask-row">
            <label htmlFor="ask-q">{mode === "bug" ? "Bug report" : "Question"}</label>
            <input id="ask-q" ref={input} autoComplete="off" spellCheck={false} value={value} placeholder={hint} data-typing={(playing && stage === "idle") || undefined} onFocus={takeOver} onChange={(e) => setValue(e.target.value)} />
            <button type="submit" className="ask-go" aria-busy={busy}>
              <span>{mode === "own" && !own ? "Choose file" : mode === "bug" ? "Trace" : "Ask"}</span>
              <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10h12M11 5l5 5-5 5" /><path d="M4 10h12M11 5l5 5-5 5" /></svg>
            </button>
          </div>
          <div className="ask-try">
            {mode === "repo" && <>
              <span className="ask-repos" role="group" aria-label="Repo">{REPOS.map((r) => <button key={r} type="button" aria-pressed={r === repo} onClick={() => { setRepo(r); void ask(HERO_RUNS.find((x) => x.repo === r)!.question, r); }}>{r}</button>)}</span>
              {HERO_RUNS.filter((r) => r.repo === repo).map((r) => <button key={r.issue} type="button" className="ask-chip" aria-pressed={result?.question === r.question && stage !== "idle"} onClick={() => void ask(r.question)}><b>#{r.issue}</b>{r.question}</button>)}
            </>}
            {mode === "bug" && <button type="button" className="ask-chip" onClick={submit}><b>#{TRAIL.number}</b>{BUG.question}</button>}
            {mode === "own" && <span className="ask-note">{own ? `${own.text.split("\n").length.toLocaleString("en-US")} lines loaded.` : "Markdown or text, up to 1 MB."} It never leaves your browser.</span>}
          </div>
          <input ref={pickFile} type="file" accept=".md,.mdx,.txt,.rst,text/*" hidden onChange={(e) => { void load(e.target.files?.[0]); e.target.value = ""; }} />
        </form>

        <div className="ask-out" data-open={(result && stage !== "idle") || playing || undefined}>
          <div className="ask-say" aria-live="polite">
            {busy && <p className="ask-busy">Reading<i /><i /><i /></p>}
            {stage === "found" && result && (
              <div key={result.question}>
                {result.quotes[0]?.heading && <p className="ask-where">{bare(result.quotes[0].heading)}</p>}
                <p className="ask-a" data-long={bare(result.quotes[0]!.text).length > 130 || undefined}>{bare(result.quotes[0]!.text)}</p>
                {mode === "bug" ? <p className="ask-src">The first of {TRAIL.filesSearched} files. The fix that was merged changed this line. <a href="#issue">Follow the whole trail</a></p>
                  : <p className="ask-src">Quoted, not written. {result.ms !== null && `${result.lines.toLocaleString("en-US")} lines searched in ${Math.max(1, Math.round(result.ms))} ms.`} {result.issue && <a href={result.issue.url}>A real question, issue #{result.issue.n}</a>}</p>}
              </div>
            )}
            {stage === "refused" && result && (
              <div key={result.question}>
                <p className="ask-a">{result.absent.length ? <>It never mentions <q>{result.absent[0]}</q>.</> : "It doesn't say."}</p>
                <p className="ask-src">All {result.sections} sections checked, so you get a no instead of a guess. {result.issue && <a href={result.issue.url}>A real question, issue #{result.issue.n}</a>}</p>
              </div>
            )}
          </div>
          {result && (
            <figure className="ask-file" data-numbers={mode !== "bug" || undefined}>
              <figcaption><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.500h5l3 3V13.500H4zM9 2.500v3h3" /></svg>{result.repo && <span>{result.repo} / </span>}{result.file}</figcaption>
              <ol key={`${result.question}${stage === "reading"}`}>
                {result.view.map((l, i) => <li key={l.n} data-hit={(stage === "found" && l.hit) || undefined} data-head={/^#{1,6} /.test(l.text) || undefined} style={{ ["--i" as string]: i }}><b>{l.n}</b><span>{l.text || " "}</span></li>)}
              </ol>
            </figure>
          )}
        </div>
      </div>
    </section>
  );
}
