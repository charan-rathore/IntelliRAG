import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Person } from "@/components/contributor";
import { Branch, happen, type Happening } from "@/components/landing/squares/branch";
import { SiteBar } from "@/components/site-bar";
import { SiteFoot } from "@/components/site-foot";
import { LESSONS } from "@/lib/git-lessons";
import { line, means, parts, run, tip, type Repo } from "@/lib/git-sim";
import { page } from "@/lib/seo";

export const Route = createFileRoute("/git")({
  head: () => page({
    path: "/git",
    title: "Learn git by using it: type a command, watch the branch move | IntelliRAG",
    description: "Five real situations, from your first fix to committing on main by mistake. Type git commands, see what every word means, and watch the branches move. Then use the same idea to version an AI model.",
  }),
  component: GitPage,
});

/* -------------------------------------------------------- the picture -- */

type Spot = { x: number; lane: number; ghost: boolean };
/** main along the bottom, your work above it, and above that whatever GitHub still has of your old version. */
function layout(r: Repo) {
  const project = new Set([...line(r, r.server), ...line(r, r.branches.main)]), seen = new Set(line(r, r.remote.main)), yours = new Set(Object.entries(r.branches).flatMap(([, id]) => line(r, id))), kept = new Set([...yours, ...project, ...Object.values(r.remote).flatMap((id) => line(r, id)), ...Object.values(r.tags)]);
  const spots = new Map<string, Spot>();
  for (const id of r.order) if (kept.has(id)) { const c = r.commits[id]!, at = Math.max(-1, ...[c.from, c.also].map((p) => (p ? spots.get(p)?.x ?? -1 : -1))) + 1; spots.set(id, { x: at, lane: project.has(id) ? 0 : yours.has(id) ? 1 : 2, ghost: project.has(id) && !seen.has(id) && !yours.has(id) }); }
  return spots;
}
function Graph({ r, cheer = false, small = false }: { r: Repo; cheer?: boolean; small?: boolean }) {
  const TOP = small ? 24 : 104, GAP = small ? 62 : 92;
  const box = useRef<HTMLDivElement>(null), [w, setW] = useState(760), spots = layout(r), far = Math.max(...[...spots.values()].map((s) => s.x)), step = small ? Math.min(74, (w - 150) / Math.max(3, far)) : Math.min(140, (w - 150) / Math.max(3, far)), up = Math.max(1, ...[...spots.values()].map((s) => s.lane));
  useEffect(() => { const ro = new ResizeObserver(([e]) => setW(Math.max(300, e!.contentRect.width))); ro.observe(box.current!); return () => ro.disconnect(); }, []);
  const px = (s: Spot) => 34 + s.x * step, py = (s: Spot) => TOP + (up - s.lane) * GAP, here = spots.get(tip(r))!;
  const names = new Map<string, Array<{ name: string; kind: "here" | "yours" | "github" | "tag" }>>(), put = (id: string, name: string, kind: "here" | "yours" | "github" | "tag") => { const l = names.get(id); if (l) l.push({ name, kind }); else names.set(id, [{ name, kind }]); };
  for (const [b, id] of Object.entries(r.branches)) put(id, b, b === r.head ? "here" : "yours");
  for (const [b, id] of Object.entries(r.remote)) put(id, `origin/${b}`, "github");
  for (const [t, id] of Object.entries(r.tags)) put(id, t, "tag");
  return (
    <div ref={box} className="gs-graph" data-small={small || undefined} style={{ height: TOP + up * GAP + (small ? 78 : 74) }} role="img" aria-label={`${small ? "When you're done: you're" : "You're"} on ${r.head}, ${line(r, tip(r)).length} commits in. ${[...names].map(([id, n]) => `${n.map((x) => x.name).join(" and ")} at ${r.commits[id]!.msg}`).join(". ")}.`}>
      <svg width={w} height="100%" aria-hidden="true">{[...spots].flatMap(([id, s]) => [r.commits[id]!.from, r.commits[id]!.also].map((p) => { const q = p && spots.get(p); if (!q) return null; const x0 = px(q), y0 = py(q), x1 = px(s), y1 = py(s), m = (x0 + x1) / 2; return <path key={`${id}${p}`} d={`M${x0} ${y0}C${m} ${y0} ${m} ${y1} ${x1} ${y1}`} data-ghost={s.ghost || undefined} data-lane={Math.max(s.lane, q.lane)} />; }))}</svg>
      {[...spots].map(([id, s]) => <i key={id} className="gs-dot" data-by={r.commits[id]!.by} data-lane={s.lane} data-ghost={s.ghost || undefined} title={`${id} ${r.commits[id]!.msg}`} style={{ transform: `translate(${px(s) - 11}px, ${py(s) - 11}px)` }} />)}
      {[...names].map(([id, n]) => { const s = spots.get(id)!; return <div key={n[0]!.name} className="gs-names" style={{ transform: `translate(${Math.min(px(s) - 12, w - 172)}px, ${s.lane === 2 ? py(s) - 44 : py(s) + 18}px)` }}>{n.map((x) => <b key={x.name} data-kind={x.kind}>{x.kind === "github" && <i className="gh" />}{x.name}</b>)}</div>; })}
      {!small && <div className="gs-who" style={{ transform: `translate(${px(here) - 24}px, ${py(here) - 86}px)` }}><Person pose={cheer ? "cheer" : "stand"} left={false} /></div>}
    </div>
  );
}

/** Where each file is now: in your folder, picked, or put away. */
function Files({ r }: { r: Repo }) {
  const at = (s: string) => Object.keys(r.files).filter((f) => r.files[f] === s), chips = (l: string[]) => (l.length ? l.map((f) => <code key={f}>{f}</code>) : <em>nothing</em>);
  return <dl className="gs-files"><div data-on={at("changed").length > 0 || undefined}><dt>Changed</dt><dd>{chips(at("changed"))}</dd></div><div data-on={at("staged").length > 0 || undefined}><dt>Picked for the commit</dt><dd>{chips(at("staged"))}</dd></div>{r.stash && <div data-on><dt>Put away</dt><dd>{chips(r.stash)}</dd></div>}</dl>;
}

/* ------------------------------------------------------- the practice -- */

/** Where the work went. Looking around or picking files moves nothing, and a merge only reaches main when you're on it. */
const heard = (typed: string, head: string): Happening | null => (/^git push/.test(typed) ? "push" : /^git (?:pull|fetch)/.test(typed) ? "pull" : /^git (?:merge|rebase)/.test(typed) ? (head === "main" ? "merge" : "pull") : /^git (?:commit|revert)/.test(typed) ? "commit" : null);

/** The lesson played to its end with its own hints, so the picture can't disagree with what the steps do. */
const goals = new Map<number, Repo>();
function goalOf(n: number): Repo {
  let r = goals.get(n);
  if (!r) { r = LESSONS[n]!.steps.reduce((x, s) => { const next = run(x, s.hint).repo; return s.then ? s.then(next) : next; }, LESSONS[n]!.from()); goals.set(n, r); }
  return r;
}

type Row = { typed: string; out: string; bad?: boolean };
function Practice() {
  const [which, setWhich] = useState(0), lesson = LESSONS[which]!, [repo, setRepo] = useState(() => lesson.from()), [at, setAt] = useState(0), [rows, setRows] = useState<Row[]>([]), [typed, setTyped] = useState(""), [hint, setHint] = useState(false), [ends, setEnds] = useState<number[]>([]);
  const input = useRef<HTMLInputElement>(null), log = useRef<HTMLDivElement>(null), over = at >= lesson.steps.length, step = lesson.steps[at];
  const open = (n: number) => { setWhich(n); setRepo(LESSONS[n]!.from()); setAt(0); setRows([]); setTyped(""); setHint(false); happen("again"); };
  useEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight }); }, [rows]);
  const said = parts(typed), before = useMemo(() => rows.map((x) => x.typed), [rows]), back = useRef(0);
  function send(e: FormEvent) {
    e.preventDefault(); const text = typed.trim(); if (!text) return;
    const a = run(repo, text); let next = a.repo, n = at;
    // A step that only asks you to look is done by that look.
    if (!a.bad && step && (/^git (?:status|log)$/.test(step.hint) ? text.startsWith(step.hint) : step.done(next, repo))) { if (step.then) next = step.then(next); n++; setHint(false); }
    // Doing more than was asked counts for the later steps too.
    while (n > at && n < lesson.steps.length && !/^git (?:status|log)$/.test(lesson.steps[n]!.hint) && lesson.steps[n]!.done(next, repo)) { const t = lesson.steps[n]!.then; if (t) next = t(next); n++; }
    const went = a.bad ? "error" : heard(text, next.head); if (went) happen(went);
    setRepo(next); setAt(n); setRows((l) => [...l.slice(-30), { typed: text, out: a.out, bad: a.bad }]); setTyped(""); back.current = 0;
    if (n >= lesson.steps.length && !ends.includes(which)) setEnds([...ends, which]);
  }
  return (
    <section className="gs" aria-label="Practice">
      <div className="gs-tabs" role="tablist" aria-label="Situations">{LESSONS.map((l, i) => <button key={l.id} role="tab" type="button" id={`gs-${l.id}`} aria-selected={i === which} aria-controls="gs-panel" onClick={() => open(i)}><i data-done={ends.includes(i) || undefined} aria-hidden="true" />{l.title}</button>)}</div>
      <div id="gs-panel" role="tabpanel" aria-labelledby={`gs-${lesson.id}`} data-stage className="gs-main">
        <div className="gs-see"><div className="gs-goal"><p>{over ? "You got here" : "Where you're heading"}</p><Graph r={goalOf(which)} small /></div><Graph r={repo} cheer={over} /><Files r={repo} /></div>
        <div className="gs-do">
          <p className="gs-story">{lesson.story}</p>
          <ol>{lesson.steps.map((s, i) => <li key={s.say} data-now={i === at || undefined} data-done={i < at || undefined} aria-current={i === at ? "step" : undefined}>{s.say}</li>)}</ol>
          <div className="gs-term">
            <div ref={log} className="gs-log" role="log" aria-live="polite" tabIndex={0} aria-label="What git said">{rows.length ? rows.map((x, i) => <div key={i}><b>$ {x.typed}</b><p data-bad={x.bad || undefined}>{x.out}</p></div>) : <p>Type a command below, or ask for a hint.</p>}</div>
            <form onSubmit={send}><label htmlFor="gs-in">$</label><input ref={input} id="gs-in" aria-label="A git command" value={typed} onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => { if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return; e.preventDefault(); back.current = Math.max(0, Math.min(before.length, back.current + (e.key === "ArrowUp" ? 1 : -1))); setTyped(back.current ? before[before.length - back.current]! : ""); }} placeholder="git status" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} /><button type="submit">Run</button></form>
          </div>
          <div className="gs-say">{over ? <><p><b>Done.</b> {lesson.learned}</p>{which + 1 < LESSONS.length ? <button type="button" className="pg-go" onClick={() => open(which + 1)}>Next: {LESSONS[which + 1]!.title}</button> : <a className="pg-go" href="/issues">Try it on a real issue</a>}</>
            : said.length ? <dl>{said.slice(-3).map((p, i) => <div key={i}><dt>{p}</dt><dd>{means(p, repo)}</dd></div>)}</dl>
            : <><button type="button" className="pg-line" onClick={() => { setHint(true); setTyped(step!.hint); input.current?.focus(); }}>{hint ? "Show it again" : "Show me the command"}</button><button type="button" className="gs-again" onClick={() => open(which)}>Start again</button></>}</div>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------- the same, for AI ---- */

const DOCS = "https://platform.claude.com/docs/en/about-claude/models/model-ids-and-versions", HUB = "https://huggingface.co/docs/transformers/main_classes/model";
function Versions() {
  const [pinned, setPinned] = useState(false);
  const rows: Array<[string, string, string]> = [["Your code", "5ac3", "5ac3"], ["The prompt", "7f02", "7f02"], ["The documents", "e5b1", "e5b1"], ["The model", "4c77982", pinned ? "4c77982" : "91e0b3a"]];
  return (
    <section className="gv" aria-labelledby="gv-h">
      <header><h2 id="gv-h">Models have versions too.</h2><p>It's the same idea. Some names stay put, like a commit. Some move, like a branch. Know which one you wrote down.</p></header>
      <div className="gv-two">
        <div className="gv-case">
          <h3>The answers got worse on Tuesday. Nobody changed the code.</h3>
          <pre>{"model = AutoModel.from_pretrained(\n    \"team/helper\""}{pinned ? <mark>{",\n    revision=\"4c77982\""}</mark> : ","}{"\n)"}</pre>
          <table><thead><tr><th scope="col"><span className="sr-only">Part</span></th><th scope="col">Monday</th><th scope="col">Tuesday</th></tr></thead><tbody>{rows.map(([what, a, b]) => <tr key={what} data-moved={a !== b || undefined}><th scope="row">{what}</th><td>{a}</td><td>{b}</td></tr>)}</tbody></table>
          <p>{pinned ? "Now Tuesday runs what Monday ran. To upgrade, change the id, run your tests, and commit it like any other change." : <>With no <code>revision</code>, you get whatever <code>main</code> points at today. Somebody pushed a new one.</>}</p>
          <button type="button" className="pg-go" aria-pressed={pinned} onClick={() => setPinned(!pinned)}>{pinned ? "Unpin it" : "Pin the model"}</button>
        </div>
        <dl className="gv-map">
          <div><dt>A commit</dt><dd><b>A name that never moves.</b> A model on Hugging Face is a git repo, so a commit id gets you the same files every time. On Claude's API, <code>claude-haiku-4-5-20251001</code> is one fixed model. <a href={HUB} target="_blank" rel="noreferrer">Hugging Face</a> <a href={DOCS} target="_blank" rel="noreferrer">Claude</a></dd></div>
          <div><dt>A branch</dt><dd><b>A name that moves.</b> <code>main</code> on Hugging Face, or <code>claude-haiku-4-5</code>, which points at the newest dated version of it. Handy to try things, risky to ship.</dd></div>
          <div><dt>A name with no date</dt><dd><b>Look it up.</b> <code>claude-opus-4-6</code> looks like it might move. It doesn't: from that generation on, the short name is the fixed one.</dd></div>
          <div><dt>A commit message</dt><dd><b>Say why you changed the prompt.</b> Keep the prompt, the model id, the documents' version and the test scores in one commit. Then "what changed?" has an answer.</dd></div>
        </dl>
      </div>
    </section>
  );
}

function GitPage() {
  return (
    <div className="pg">
      <Branch tale="git" />
      <SiteBar at="git" action={<a className="bar-go" href="/issues">Find an issue</a>} />
      <main className="pg-in gs-page">
        <header className="gs-head"><h1>Type it. Watch it move.</h1><p>Five situations you'll meet in your first month. Nothing here can break, so try the wrong command too. In a real repo, <a href="/trail">git trail</a> lets you undo even what you never committed.</p></header>
        <Practice />
        <Versions />
      </main>
      <SiteFoot />
    </div>
  );
}
