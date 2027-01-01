/**
 * One question about one project: if you send it a fix, will it land? Reached by swapping github.com for this site in
 * any address, so it has to answer without being asked anything else.
 */
import { useEffect, useRef, useState } from "react";
import { Branch } from "@/components/landing/squares/branch";
import { SiteBar } from "@/components/site-bar";
import { SiteFoot } from "@/components/site-foot";
import type { ScoutResult } from "@/lib/rag/issue-scout-run";
import { nameOf } from "@/lib/seo";
import { answerOf, type Record } from "@/lib/rag/welcome";
import { scout } from "@/lib/scout-client";

const KINDS = ["merged", "waiting", "closed"] as const;
const SAID = { merged: "merged", waiting: "still waiting", closed: "closed" };
const H = 212, MAIN = 22, FROM = 190;

/** Every pull request is a branch. The merged ones reach the main line, the rest show where they stopped. */
function Landing({ r }: { r: Record | null }) {
  const box = useRef<HTMLDivElement>(null), [w, setW] = useState(1100);
  useEffect(() => { const ro = new ResizeObserver(([e]) => setW(Math.max(280, e!.contentRect.width))); ro.observe(box.current!); return () => ro.disconnect(); }, []);
  const total = r?.judged ?? 60, per = Math.max(1, Math.ceil(total / (w / 7.5))), gap = 26;
  const groups = KINDS.map((k) => ({ k, n: r?.[k] ?? 0, lines: r ? Math.ceil(r[k] / per) : k === "waiting" ? 60 : 0 })).filter((g) => g.lines);
  const step = (w - 24 - gap * (groups.length - 1)) / Math.max(1, groups.reduce((n, g) => n + g.lines, 0));
  let x = 4;
  const placed = groups.map((g) => { const at = x; x += g.lines * step + gap; return { ...g, at }; });
  return (
    <div ref={box} className="land-map" data-ready={r ? "" : undefined}>
      <svg width={w} height={H} role="img" aria-label={r ? `Of ${r.judged} pull requests, ${r.merged} reached the main line, ${r.waiting} are still waiting and ${r.closed} were closed.` : "Counting"}>
        <path className="land-main" d={`M0 ${MAIN}H${w}`} />
        {placed.map((g) => Array.from({ length: g.lines }, (_, i) => {
          const a = g.at + i * step, d = g.k === "merged" ? `M${a} ${FROM}V${MAIN + 40}C${a} ${MAIN + 14} ${a + 4} ${MAIN + 6} ${a + 12} ${MAIN}` : `M${a} ${FROM}V${g.k === "waiting" ? 104 : 152}`;
          return <g key={`${g.k}${i}`} data-k={g.k} style={{ animationDelay: `${Math.round((a / w) * 700)}ms` }}><path d={d} />{g.k === "waiting" ? <circle cx={a} cy={100} r={2.6} /> : g.k === "closed" ? <path d={`M${a - 2.6} 152h5.2`} /> : null}</g>;
        }))}
      </svg>
      {r && <ol>{placed.map((g) => <li key={g.k} data-k={g.k}><b>{g.n}</b> {SAID[g.k]}</li>)}</ol>}
      {r && per > 1 && <p>Each line is about {per} pull requests.</p>}
    </div>
  );
}

const time = (hours: number) => (hours < 1.5 ? "an hour" : hours < 36 ? `${Math.round(hours)} hours` : hours < 36 * 24 ? `${Math.round(hours / 24)} days` : `${Math.round(hours / 24 / 30)} months`);

export function Land({ repo, issue }: { repo: string; issue?: number }) {
  const [state, setState] = useState<ScoutResult | string | null>(null), [copied, setCopied] = useState(false), name = nameOf(repo);
  useEffect(() => {
    let on = true; setState(null);
    scout(issue ? `${repo}/issues/${issue}` : repo, "", true, 4).then((r) => { if (on) setState(r); }, (e: unknown) => { if (on) setState(e instanceof Error ? e.message : "Something went wrong."); });
    return () => { on = false; };
  }, [repo, issue]);
  const r = typeof state === "object" ? state : null, w = r?.welcome ?? null, rec = w?.record ?? null, free = r?.picks.filter((p) => p.pickable).slice(0, 3) ?? [], one = issue ? r?.picks.find((p) => p.number === issue) : undefined;
  const copy = async () => { try { await navigator.clipboard.writeText(window.location.href); setCopied(true); window.setTimeout(() => setCopied(false), 1600); } catch { setCopied(false); } };
  return (
    <div className="pg">
      <Branch tale="issues" />
      <SiteBar at="issues" action={<a className="bar-go" href="/first-contribution">New to this?</a>} />
      <main className="pg-in land">
        <header>
          <p><a href={`https://github.com/${repo}`} target="_blank" rel="noreferrer"><i className="gh" aria-hidden="true" />{repo}</a>{r && <button type="button" onClick={() => void copy()}>{copied ? "Copied" : "Copy this link"}</button>}</p>
          <h1>If you send {name} a fix, will it land? <span aria-live="polite">{typeof state === "string" ? "" : r ? answerOf(w) : "Counting…"}</span></h1>
        </header>
        {typeof state === "string" ? <p role="alert" className="find-bad">{state}</p> : <>
          {one && <section className="land-one" data-free={one.pickable || undefined}>
            <h2>{one.pickable ? "This issue looks free." : "This issue isn't free right now."} <a href={one.url} target="_blank" rel="noreferrer">#{one.number}</a></h2>
            <p>{one.title}</p>
            <ul className="plan-why">{one.reasons.slice(0, 4).map((x) => <li key={x.text} data-no={x.sign === "-" || undefined}>{x.text}</li>)}</ul>
            <a className={one.pickable ? "pg-go" : "pg-line"} href={`/issues?${new URLSearchParams({ repo: `${repo}/issues/${issue}` })}`}>See the plan for it</a>
          </section>}
          {(!r || rec) && <Landing r={rec} />}
          {!r && <div className="land-say"><p>Reading the pull requests strangers opened here one to four months ago.</p></div>}
          {w && <div className="land-say"><p>{w.say}</p><p>{rec ? `Counted from what was opened, not what was closed, so the ones nobody answered are in it. The team and bots are left out.${rec.sampled ? " On a project this busy, that means the newest two hundred." : ""} Projects change: in 28 we checked, the share moved 10 points in four months, and over 20 in four of them.` : "There are too few recent ones to count what happened to each."}</p></div>}
          {r && <div className="land-facts">
            {rec && rec.newcomers.judged >= 5 && rec.newcomers.judged < rec.judged && <div><b>{rec.newcomers.merged} of {rec.newcomers.judged}</b><p>merged from people who sent only one or two, which is closer to your chances than a regular's.</p></div>}
            {w?.hours != null && w.merged >= 5 && <div><b>{time(w.hours)}</b><p>or less for half of the ones that were merged. Give it that long before you ask.</p></div>}
            <div><b>{r.considered.toLocaleString("en-US")}</b><p>open issues{r.alreadyBeingFixed ? `, and ${r.alreadyBeingFixed} of them already ${r.alreadyBeingFixed === 1 ? "has" : "have"} a pull request` : ""}.</p></div>
          </div>}
          {r && (r.notes.length > 0 || free.length > 0) && <div className="land-two">
            {r.notes.length > 0 && <section><h2>Read this first</h2>{r.notes.slice(0, 3).map((n) => <p key={n}>{n}</p>)}</section>}
            {!issue && free.length > 0 && <section><h2>Where you could start</h2><ul>{free.map((p) => <li key={p.number}><a href={`/issues?${new URLSearchParams({ repo: `${repo}/issues/${p.number}` })}`}>{p.title.replace(/`/g, "")}</a><span>{p.reasons.find((x) => x.sign === "+")?.text}</span></li>)}</ul><p>Pick one. A single fix you can explain does more for you than five quick ones.</p></section>}
          </div>}
        </>}
        <section className="land-swap" aria-labelledby="swap-h">
          <h2 id="swap-h">Works on any GitHub page.</h2>
          <p><s>github.com</s><b>tryintellirag.vercel.app</b>/{repo}{issue ? `/issues/${issue}` : ""}</p>
          <span>Change the first part of the address and press Enter. A project, an issue, no sign-in and nothing to install.</span>
        </section>
      </main>
      <SiteFoot />
    </div>
  );
}
