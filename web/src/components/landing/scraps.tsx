import type { ReactNode } from "react";
import { Sheet, Stroke, RINGS } from "@/components/sheet";
import { EXAMPLE } from "@/lib/check-example";
import { HERO_RUNS } from "./hero-data";
import { TRAIL } from "./issue-data";
import { LOOKED, TAKEN } from "./squares/scenes";

/** The question everyone asks first, answered with a real one marked by hand. */
export function Why() {
  return (
    <section id="why" className="why" aria-labelledby="lp-why">
      <div className="why-say">
        <h2 id="lp-why" className="lp-h2">Why not just ask ChatGPT?</h2>
        <p>Do. Then check it. A model remembers a repo the way it was when it was trained, and it sounds just as sure about the parts that have moved since.</p>
        <p>IntelliRAG doesn't remember anything. It opens the files as they are today, quotes the line, and tells you when the answer isn't there.</p>
        <a className="lp-btn lp-btn-solid" href="/check">Check an answer you got</a>
      </div>
      <Sheet {...EXAMPLE} by="Written from memory by Claude Opus 5.6" />
    </section>
  );
}

const run = HERO_RUNS[0]!, page = run.view.filter((l) => l.n >= 350 && l.n <= 355), never = "never settle";
const groups = Array.from({ length: Math.ceil(LOOKED / 5) }, (_, i) => Math.min(5, LOOKED - i * 5));

/** Seventy-two strokes, in fives. The struck-out ones were already taken. */
function Tally() {
  return (
    <div className="scrap tally" role="img" aria-label={`A tally of ${LOOKED} issues, ${TAKEN} of them crossed out`}>
      <p>{LOOKED} issues looked free</p>
      <div>{groups.map((n, i) => (
        <svg key={i} viewBox="0 0 60 44" data-gone={i < TAKEN / 5 || undefined}>
          {Array.from({ length: Math.min(n, 4) }, (_, k) => <path key={k} d={`M${11 + k * 11 + (i * k) % 3} ${6 + (i + k) % 3}L${9 + k * 11 + (i + k) % 3} ${37 - (i * 2 + k) % 4}`} />)}
          {n === 5 && <path d={`M2 ${30 - (i % 4)}L56 ${10 + (i % 5)}`} />}
          {i < TAKEN / 5 && <path className="x" d={i % 2 ? "M4 12C22 14 38 28 57 34M55 8C40 16 20 32 5 37" : "M3 35C20 26 42 14 56 6M6 7C20 18 40 30 58 33"} />}
        </svg>
      ))}</div>
      <p className="red">{TAKEN} had someone's fix waiting</p>
    </div>
  );
}

const STEPS: Array<{ title: string; says: string; href: string; go: string; scrap: ReactNode }> = [
  { title: "Pick an issue nobody's on", says: "Labels go stale. We read the open pull requests too, and leave out anything that already has a fix waiting.", href: "/issues", go: "Find one", scrap: <Tally /> },
  { title: "Understand the repo", says: "Ask in plain words. You get the sentence that answers, and its line number.", href: "/ask", go: "Ask a repo", scrap: (
    <div className="scrap printout">
      <p className="hand">“{run.question}”</p>
      <pre>{page.map((l) => <span key={l.n} data-n={l.n}>{l.hit ? <>{l.text.slice(0, l.text.indexOf("**" + never))}<b>{never}</b>{l.text.slice(l.text.indexOf(never) + never.length + 2, l.text.indexOf(". This") + 1)}</> : l.text}{"\n"}</span>)}</pre>
      <p className="hand red">no, they just hang</p>
    </div>) },
  { title: "Find the bug", says: `${TRAIL.filesSearched} files in pytest, and a stranger's bug report. This is where it said to look first.`, href: "#issue", go: "Follow it", scrap: (
    <div className="scrap files">
      <ul>{TRAIL.leads.map((l, i) => <li key={l.path}>{i ? l.path : <mark><code>{l.path}</code><Stroke d={RINGS[2]!} order={0} /></mark>}</li>)}</ul>
      <p className="hand red">start here</p>
    </div>) },
  { title: "Send the fix", says: "Start from a test that fails, make it pass, and send both. That bug's real fix was three files.", href: "/first-contribution", go: "See the steps", scrap: (
    <div className="scrap diff">
      <ul>{[...TRAIL.fix.changed].reverse().map((f) => <li key={f.path}><code>{f.path}</code><i>+{f.added}</i>{f.removed ? <s>−{f.removed}</s> : null}</li>)}</ul>
      <a className="hand" href={TRAIL.fix.url}>merged, {new Date(TRAIL.fix.mergedAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" })}</a>
    </div>) },
];

/** The whole job, in the order you'd do it, with what's on the desk at each point. */
export function Journey() {
  return (
    <section id="journey" className="jr" aria-labelledby="lp-journey">
      <h2 id="lp-journey" className="lp-h2">From your first issue<br />to your first merge.</h2>
      <ol>
        {STEPS.map((s) => (
          <li key={s.title}>
            <div><h3>{s.title}</h3><p>{s.says}</p><a className="lp-link" href={s.href}>{s.go}</a></div>
            {s.scrap}
          </li>
        ))}
      </ol>
    </section>
  );
}
