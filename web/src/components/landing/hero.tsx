import { useCallback, useEffect, useLayoutEffect, useRef, useState, type DragEvent } from "react";
import type { AskResult, FileLine } from "@/lib/landing-ask";
import { PINNED, PINNED_AT, readmeOf, repoFrom } from "@/lib/landing-repo";
import { HERO_RUNS, type HeroRun } from "./hero-data";
import { TRAIL } from "./issue-data";
import { liftLine } from "./lift";
import { useSuggestions } from "@/components/start-box";
import { Cells } from "./squares/cells";
import { field } from "./squares/scenes";
import { Brackets } from "./squares/spine";

export type AskStage = "idle" | "reading" | "found" | "refused";
type Shown = { question: string; repo: string; file: string; lines: number; ms: number | null; issue?: { n: number; url: string }; view: FileLine[] } & AskResult;
type Mode = "repo" | "bug" | "own";

const MODES: Array<{ id: Mode; label: string; icon: string | null }> = [
  { id: "repo", label: "Any repo", icon: null },
  { id: "bug", label: "Bug report", icon: "M5.500 6.500a2.500 2.500 0 0 1 5 0M5 7h6v3a3 3 0 0 1-6 0zM8 7v6M2.500 8.500H5M11 8.500h2.500M3 13l2.200-1.700M13 13l-2.200-1.700M3.500 4.500 5.300 7M12.500 4.500 10.700 7" },
  { id: "own", label: "Your own file", icon: "M8 10.500V3M5 5.800 8 2.800l3 3M3 10v2.500A1.500 1.500 0 0 0 4.500 14h7a1.500 1.500 0 0 0 1.500-1.500V10" },
];
const REPOS = Object.keys(PINNED);
const short = (repo: string) => PINNED[repo.toLowerCase()] ?? repo;
const full = (name: string) => REPOS.find((r) => PINNED[r] === name) ?? name;
/** GitHub's own mark (public/logos/github.svg), in the colour of the text beside it. */
const GitHubMark = () => <i className="gh" aria-hidden="true" />;
const HILLS = field(0.42);
/** The whole manual. Each step lights as the box below does it, and pressing one takes you there. */
const HOW = [{ id: "repo", says: "Name any public repo", to: "ask-repo" }, { id: "ask", says: "Ask it in plain words", to: "ask-q" }, { id: "line", says: "Get the line that answers", to: "ask-go" }];
/** Why somebody is here, in their words, and what they get. One of these is true of nearly everyone who arrives. */
const DOORS = [
  { href: "#ask-q", you: "I have a question about a project", get: "Ask below. You get the line that answers it" },
  { href: "/issues", you: "I want something to fix", get: "Issues nobody has taken, and where to start" },
  { href: "/review", you: "I've made a fix", get: "See what a reviewer would ask, before you send it" },
];
const READ_MS = 900, HOLD_MS = 5600, TYPE_MS = 38;
const shown = (r: HeroRun): Shown => ({ ...r, repo: full(r.repo), ms: null, issue: { n: r.issue, url: r.url } });
const bare = (s: string) => s.replace(/\*\*|`|\\$/g, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** GitHub's open-issue icon (Octicons, MIT): these are real issues. */
const IssueDot = () => <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 9.500a1.500 1.500 0 1 0 0-3 1.500 1.500 0 0 0 0 3" /><path d="M8 0a8 8 0 1 1 0 16A8 8 0 0 1 8 0M1.500 8a6.500 6.500 0 1 0 13 0 6.500 6.500 0 0 0-13 0" /></svg>;

/** The bug the issue section below follows in full: the first lead, and the line its merged fix changed. */
const BUG = {
  question: TRAIL.title.map((t) => t.text).join(""),
  path: TRAIL.leads[0]!.path,
  view: TRAIL.fix.hunk.filter((l) => !l.startsWith("+")).map((l, n): FileLine => ({ n, text: l.slice(1), ...(l.startsWith("-") ? { hit: true as const } : {}) })),
};

/** The answering line on GitHub, at the version we read when we know it. */
const lineUrl = (r: Shown) => { const at = PINNED_AT[r.repo.toLowerCase()], line = r.view.find((l) => l.hit)?.n; return `https://github.com/${r.repo}/blob/${at ?? "HEAD"}/${r.file}?plain=1${line ? `#L${line}` : ""}`; };

/** What you'd say in the thread, with the line it rests on. It links to the exact line where we know which version was read. */
function reply(r: Shown, own: boolean): string {
  const quote = r.quotes[0] ? bare(r.quotes[0].text) : "", line = r.view.find((l) => l.hit)?.n;
  if (r.outcome === "refused") return `I read ${r.file} and couldn't find this covered${r.absent[0] ? ` (no mention of "${r.absent[0]}")` : ""}. Worth adding?`;
  const where = `${r.file}${line ? `, line ${line}` : ""}`, key = r.repo.toLowerCase(), at = PINNED[key] ? PINNED_AT[key] : "HEAD";
  return `> ${quote}\n\n${own || !r.repo ? where : `[${where}](https://github.com/${r.repo}/blob/${at ?? "HEAD"}/${r.file}${at && line ? `?plain=1#L${line}` : ""})`}`;
}
function Reply({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => { try { await navigator.clipboard.writeText(text); setCopied(true); window.setTimeout(() => setCopied(false), 1400); } catch { setCopied(false); } };
  return <div className="ask-reply"><div><span>Reply on GitHub with this</span><button type="button" onClick={() => void copy()}>{copied ? "Copied" : "Copy"}</button></div><pre>{text}</pre></div>;
}

const begin = (q: string) => window.location.assign(`/first-contribution?${new URLSearchParams({ q })}`);

/**
 * One box. Ask any public repo (two come ready, with real questions from their
 * issue trackers), trace a bug report to a file, or drop in a file of your own. Until someone touches
 * it, it asks for itself; after that it's theirs, and it answers in the
 * browser with the engine the product runs (lib/landing-ask.ts).
 */
export function Hero() {
  const [mode, setMode] = useState<Mode>("repo");
  const [repo, setRepo] = useState<string>(REPOS[0]!);
  const [stage, setStage] = useState<AskStage>("found");
  const [result, setResult] = useState<Shown | null>(shown(HERO_RUNS[0]!));
  const [typed, setTyped] = useState(HERO_RUNS[0]!.question);
  const [value, setValue] = useState("");
  const [own, setOwn] = useState<{ name: string; text: string } | null>(null);
  const [over, setOver] = useState(false);
  const [where, setWhere] = useState<string>(REPOS[0]!);
  const [trouble, setTrouble] = useState("");
  const [playing, setPlaying] = useState(false);
  const [turn, setTurn] = useState(0);
  /** A newcomer's question this one sounds like, offered when the repository has nothing. */
  const [aside, setAside] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const card = useRef<HTMLDivElement>(null), form = useRef<HTMLFormElement>(null), input = useRef<HTMLInputElement>(null), pickFile = useRef<HTMLInputElement>(null);
  const theirs = useRef(false), ticket = useRef(0);
  const takeOver = useCallback(() => { theirs.current = true; setTouched(true); setPlaying(false); }, []);

  useEffect(() => {
    if (calm()) return;
    const id = window.setTimeout(() => { if (!theirs.current) setPlaying(true); }, 3200);
    return () => window.clearTimeout(id);
  }, []);
  // "/" puts the cursor in the box from anywhere on the page, the way it does on GitHub.
  useEffect(() => {
    const slash = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).closest("input, textarea, select, [contenteditable]")) return;
      e.preventDefault(); input.current?.focus();
    };
    window.addEventListener("keydown", slash);
    return () => window.removeEventListener("keydown", slash);
  }, []);
  // The replay: type the next real issue, read, answer, hold.
  useEffect(() => {
    if (!playing) return;
    const next = HERO_RUNS[(turn + 1) % HERO_RUNS.length]!;
    const done = stage === "found" || stage === "refused";
    const id = window.setTimeout(() => {
      if (document.hidden) { setTurn((n) => n); return; }
      if (done) { setStage("idle"); setTyped(""); setRepo(full(next.repo)); setWhere(full(next.repo)); }
      else if (stage === "idle" && typed.length < next.question.length) setTyped(next.question.slice(0, typed.length + 1));
      else if (stage === "idle") { setResult(shown(next)); setStage("reading"); }
      else { setStage(next.outcome); setTurn((n) => n + 1); }
    }, done ? HOLD_MS : stage === "reading" ? READ_MS : typed.length === 0 ? 420 : typed.length < next.question.length ? TYPE_MS : 420);
    return () => window.clearTimeout(id);
  }, [playing, stage, typed, turn]);

  const settle = useCallback((r: Shown, wait = READ_MS) => {
    const mine = ++ticket.current;
    setResult(r); setStage("reading");
    window.setTimeout(() => { if (ticket.current === mine) setStage(r.outcome); }, calm() ? 0 : wait);
  }, []);
  const ask = useCallback(async (text: string, from = repo) => {
    const pasted = mode === "repo" && /github\.com\//i.test(text) ? repoFrom(text) : null;
    if (pasted) { setValue(""); return void move(pasted); }
    const q = text.trim();
    takeOver(); setTrouble("");
    if (mode === "own" && !own) return pickFile.current?.click();
    if (!q) return input.current?.focus();
    setValue(q);
    const known = mode === "repo" && HERO_RUNS.find((r) => full(r.repo) === from && r.question === q);
    if (known) return settle(shown(known));
    // "How do I get into GSoC?" isn't a question for one project's README.
    const newcomers = mode === "repo" ? await import("@/lib/start/start") : null;
    if (newcomers?.forNewcomers(q)) return begin(q);
    const mine = ++ticket.current;
    setStage("reading");
    const [{ askDocument, windowOn }, source] = await Promise.all([import("@/lib/landing-ask"), mode === "own" ? { file: own!.name, text: own!.text } : readmeOf(from).catch(() => null)]);
    if (ticket.current !== mine) return;
    if (!source) { setStage("idle"); setResult(null); return setTrouble(`Couldn't read a README at github.com/${from}. Is it public?`); }
    const t0 = performance.now(), r = askDocument(source.text, q, mode === "own" ? undefined : from), ms = performance.now() - t0;
    setAside(r.outcome === "refused" ? newcomers?.afterNothing(q)?.q ?? null : null);
    settle({ ...r, question: q, repo: mode === "own" ? "" : from, file: source.file, lines: source.text.split("\n").length, ms, view: windowOn(source.text, r.quotes) }, 520);
  }, [mode, own, repo, settle, takeOver]);
  /** Point the box at another repo: its README is fetched, and the page behind becomes that file. */
  const move = async (to: string | null) => {
    takeOver(); setTrouble("");
    if (!to) return setTrouble("Type it as owner/name, or paste the GitHub link.");
    const mine = ++ticket.current;
    setWhere(to); setValue(""); setResult(null); setStage("reading");
    const d = await readmeOf(to).catch(() => null);
    if (ticket.current !== mine) return;
    setStage("idle");
    if (!d) return setTrouble(`Couldn't read a README at github.com/${to}. Is it public?`);
    setRepo(to);
    const first = HERO_RUNS.find((r) => full(r.repo) === to);
    if (first) { setValue(first.question); settle(shown(first)); } else input.current?.focus();
  };

  const load = async (f: File | undefined) => {
    if (!f) return;
    takeOver(); setMode("own");
    const text = f.size > 1_000_000 ? "" : (await f.text()).replace(/\r\n?/g, "\n");
    if (!text.trim() || text.includes("\u0000")) { setOwn(null); setResult(null); setStage("idle"); setValue(""); input.current?.focus(); return; }
    setOwn({ name: f.name, text }); setValue(""); setResult(null); setStage("idle"); input.current?.focus();
  };
  const switchTo = (m: Mode) => {
    takeOver(); ticket.current++; setMode(m); setTrouble(""); setValue(""); setTyped("");
    if (m === "repo") { const run = HERO_RUNS.find((r) => full(r.repo) === repo); setResult(run ? shown(run) : null); setValue(run?.question ?? ""); setStage(run?.outcome ?? "idle"); }
    else { setResult(null); setStage("idle"); }
  };
  const submit = () => {
    if (mode !== "bug") return void ask(value || (playing || !theirs.current ? result?.question ?? typed : ""));
    takeOver();
    if (value.trim() && value.trim() !== BUG.question) { if (/github\.com\/[^/\s]+\/[^/\s]+\/issues\/\d+/i.test(value)) window.location.assign(`/issues?${new URLSearchParams({ repo: value.trim() })}`); else setTrouble("Paste the issue's GitHub link, so we know which project's code to look in."); }
    else { setValue(BUG.question); settle({ outcome: "found", quotes: [{ heading: null, text: `Start in ${BUG.path}` }], absent: [], sections: 0, question: BUG.question, repo: "pytest-dev/pytest", file: BUG.path, lines: 0, ms: null, issue: { n: TRAIL.number, url: TRAIL.url }, view: BUG.view }, 1200); }
  };
  const before = useRef<AskStage>(stage);
  useLayoutEffect(() => { if (before.current === "reading" && stage === "found") liftLine(card.current!.querySelector(".ask-file li[data-hit]"), card.current!.querySelector(".ask-a")); before.current = stage; }, [stage]);
  const hint = mode === "bug" ? "Paste a GitHub issue link" : mode === "own" ? (own ? `Ask ${own.name} anything` : "Drop a README, notes or a spec here") : touched ? `Ask ${short(repo).split("/").pop()} anything` : typed || " ";
  const busy = stage === "reading";
  // While the replay types its next question, the last answer stays, dimmed: a visitor never lands on an empty box.
  const past = stage === "idle" && result !== null;
  const showing = past ? result.outcome : stage;

  const start = useSuggestions(value, begin, 1.6);
  const step = stage === "found" || stage === "refused" ? 2 : stage === "reading" || typed || value || mode !== "repo" ? 1 : 0;

  const questions = mode === "repo" ? HERO_RUNS.filter((r) => full(r.repo) === repo) : [];

  return (
    <section className="lp-hero" aria-labelledby="lp-title">
      <Cells size={15} scene={HILLS} className="hero-field" />
      <div className="hero-head">
        <h1 id="lp-title" className="lp-h1">Ask your repo.<br />Get the line that proves it.</h1>
        <div>
          <p className="lp-lede">For any public project on GitHub. What brings you here?</p>
          <ul className="doors">
            {DOORS.map((d) => <li key={d.href}><a href={d.href} onClick={d.href === "#ask-q" ? (e) => { e.preventDefault(); if (mode !== "repo") switchTo("repo"); card.current?.scrollIntoView({ block: "nearest", behavior: calm() ? "auto" : "smooth" }); input.current?.focus({ preventScroll: true }); } : undefined}><b>{d.you}</b><span>{d.get}</span></a></li>)}
          </ul>
        </div>
      </div>

      <ol className="howto" aria-label="How to use it">
        {HOW.map((h, i) => <li key={h.id} data-on={i === step || undefined} data-done={i < step || undefined}><button type="button" onClick={() => { takeOver(); if (mode !== "repo") switchTo("repo"); requestAnimationFrame(() => { const el = document.getElementById(h.to); el?.focus({ preventScroll: true }); if (i === 2 && !busy) submit(); }); }}><b>{i + 1}</b>{h.says}</button></li>)}
      </ol>

      <div
        ref={card} className="ask" data-stage={stage} data-mode={mode} data-over={over || undefined}
        onDragOver={(e: DragEvent) => { e.preventDefault(); setOver(true); }}
        onDragLeave={(e: DragEvent) => { if (!card.current!.contains(e.relatedTarget as Node)) setOver(false); }}
        onDrop={(e: DragEvent) => { e.preventDefault(); setOver(false); void load(e.dataTransfer.files[0]); }}
      >
        <form ref={form} onSubmit={(e) => { e.preventDefault(); start.hide(); submit(); }}>
          <i className="win-lights" aria-hidden="true"><b /><b /><b /></i>
          <div className="ask-modes" role="tablist" aria-label="What do you want to do?" style={{ ["--at" as string]: MODES.findIndex((m) => m.id === mode) }}>
            <Brackets watch={mode} />
            {MODES.map((m) => (
              <button key={m.id} type="button" role="tab" aria-selected={m.id === mode} data-on={m.id === mode || undefined} onClick={() => switchTo(m.id)}>
                {m.icon ? <svg viewBox="0 0 16 16" aria-hidden="true"><path d={m.icon} /></svg> : <GitHubMark />}{m.label}
              </button>
            ))}
          </div>
          <div className="ask-sheet">
            <div className="ask-row" onPointerDown={(e) => { if (!(e.target as HTMLElement).closest("button, input")) { e.preventDefault(); input.current?.focus(); } }}>
              <svg className="ask-lens" viewBox="0 0 20 20" aria-hidden="true"><circle cx="9" cy="9" r="5.2" /><path d="m13 13 4 4" /></svg>
              <label htmlFor="ask-q">{mode === "bug" ? "Bug report" : "Question"}</label>
              <input id="ask-q" ref={input} autoComplete="off" spellCheck={false} value={value} placeholder={hint} data-typing={(playing && stage === "idle") || undefined} {...(mode === "repo" ? start.box : {})} onFocus={() => { takeOver(); start.show(); }} onChange={(e) => { setValue(e.target.value); start.show(); }} />
              {value ? <button type="button" className="ask-clear" aria-label="Clear the question" onClick={() => { setValue(""); input.current?.focus(); }}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4.500 4.500 7 7m0-7-7 7" /></svg></button> : <kbd aria-hidden="true">/</kbd>}
              <button type="submit" id="ask-go" className="ask-go" aria-busy={busy}>
                <span>{mode === "own" && !own ? "Choose file" : mode === "bug" ? "Trace" : "Ask"}</span>
                <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M15.500 4.500v4a3 3 0 0 1-3 3h-8M8 8l-3.500 3.500L8 15" /></svg>
              </button>
            </div>
            {mode === "repo" && value !== result?.question && start.list("New to open source? People ask")}
            <div className="ask-in">
              {mode === "repo" && <>
                <GitHubMark />
                <label htmlFor="ask-repo">Repo</label>
                <input id="ask-repo" list="ask-repos" autoComplete="off" spellCheck={false} value={where} aria-describedby="ask-note"
                  onFocus={(e) => { takeOver(); e.target.select(); }} onChange={(e) => { setWhere(e.target.value); const to = repoFrom(e.target.value); if (to && REPOS.includes(to)) void move(to); }}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void move(repoFrom(where)); } }}
                  onBlur={() => { const to = repoFrom(where); if (to && to !== repo && !trouble) void move(to); else if (!to) setWhere(repo); }} />
                <datalist id="ask-repos">{REPOS.map((r) => <option key={r} value={r} />)}</datalist>
              </>}
              <span id="ask-note" role="status" data-bad={trouble ? true : undefined}>{trouble || (mode === "repo" ? "Change this to any public repo" : mode === "bug" ? "We'll read the report, then the project's code" : own ? `${own.name}, ${own.text.split("\n").length.toLocaleString("en-US")} lines. It stays in your browser.` : "Markdown or text, up to 1 MB. It stays in your browser.")}</span>
            </div>
          </div>
          {(questions.length > 0 || mode === "bug") && <div className="ask-try">
            <span>{mode === "bug" ? "A real one" : "People asked"}</span>
            {questions.map((r) => <button key={r.issue} type="button" className="ask-chip" aria-pressed={result?.question === r.question && stage !== "idle"} onClick={() => void ask(r.question)}><IssueDot />{r.question}</button>)}
            {mode === "bug" && <button type="button" className="ask-chip" onClick={submit}><IssueDot />{BUG.question}</button>}
          </div>}
          <input ref={pickFile} type="file" accept=".md,.mdx,.txt,.rst,text/*" hidden onChange={(e) => { void load(e.target.files?.[0]); e.target.value = ""; }} />
        </form>

        <div className="ask-out" data-past={(past && playing) || undefined} data-open={result !== null || undefined}>
          <div className="ask-say" aria-live="polite">
            {busy && <p className="ask-busy">Reading<i /><i /><i /></p>}
            {showing === "found" && result && (
              <div key={result.question} data-lifted="">
                {result.quotes[0]?.heading && <p className="ask-where">{bare(result.quotes[0].heading)}</p>}
                <p className="ask-a" data-long={bare(result.quotes[0]!.text).length > 130 || undefined}>{bare(result.quotes[0]!.text)}</p>
                {mode === "bug" ? <p className="ask-src">The first of {TRAIL.filesSearched} files. The fix that was merged changed this line. <a href="#issue">Follow the whole trail</a></p>
                  : <p className="ask-src">Quoted, not written. {result.ms !== null && `${result.lines.toLocaleString("en-US")} lines searched in ${Math.max(1, Math.round(result.ms))} ms.`} {result.issue && <a href={result.issue.url}>A real question, issue #{result.issue.n}</a>}</p>}
                {mode !== "bug" && <Reply text={reply(result, mode === "own")} />}
              </div>
            )}
            {showing === "refused" && result && (
              <div key={result.question}>
                <p className="ask-a">{result.absent.length ? <>It never mentions <q>{result.absent[0]}</q>.</> : "It doesn't say."}</p>
                <p className="ask-src">{result.sections > 1 ? `All ${result.sections} sections` : "The whole file"} checked, so you get a no instead of a guess. {result.issue && <a href={result.issue.url}>A real question, issue #{result.issue.n}</a>}</p>
                {aside && mode === "repo" && result.question === value && <p className="ask-aside">Asking about open source in general? <a href={`/first-contribution?${new URLSearchParams({ q: value })}`}>{aside}</a></p>}
                <Reply text={reply(result, mode === "own")} />
              </div>
            )}
          </div>
          {result && (
            <figure className="ask-file" data-numbers={mode !== "bug" || undefined}>
              <figcaption>{result.repo ? <GitHubMark /> : <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.500h5l3 3V13.500H4zM9 2.500v3h3" /></svg>}{result.repo && <span>{result.repo} / </span>}{result.file}{mode === "repo" && showing === "found" && <a href={lineUrl(result)}>Open line {result.view.find((l) => l.hit)?.n}</a>}</figcaption>
              <ol key={`${result.question}${stage === "reading"}`}>
                {result.view.map((l, i) => <li key={l.n} data-hit={(showing === "found" && l.hit) || undefined} data-head={/^#{1,6} /.test(l.text) || undefined} style={{ ["--i" as string]: i }}><b>{l.n}</b><span>{l.text || " "}</span></li>)}
              </ol>
            </figure>
          )}
        </div>
      </div>
    </section>
  );
}
