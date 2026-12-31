import { useState } from "react";
import { noteFor, YOURS, type Pile, type Queue, type Waiting } from "@/lib/queue";

const NAMES: Record<Pile, [string, string]> = {
  merge: ["Approved, waiting", "No check fails. Look for conflicts, then merge"],
  same: ["Two on one issue", "Pick one, thank the rest"],
  done: ["Issue already closed", "Ask if anything is left"],
  answered: ["They answered you", "It's your turn again"],
  unread: ["Nobody has replied", "Longest wait first"],
  theirs: ["Waiting on them", ""],
  quiet: ["Gone quiet", ""],
};
const FEW = 5, n = (v: number) => v.toLocaleString("en-US");

/** Every open pull request in a project as one square, then the decisions it needs, cheapest first. */
export function QueueList({ q }: { q: Queue }) {
  const of = (p: Pile) => q.rows.filter((r) => r.pile === p), yours = q.rows.filter((r) => YOURS.includes(r.pile)).length, rest = q.rows.length - yours;
  if (!q.total) return <div data-stage className="rv tn-none"><h2>{q.repo} has nothing open.</h2><p>Every pull request there is merged or closed.</p></div>;
  const go = (p: Pile) => document.getElementById(`q-${p}`)?.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  return (
    <article data-stage className="rv" aria-label={`Open pull requests in ${q.repo}`}>
      <header className="tn-head">
        <p>{q.repo}<span>{n(q.total)} open</span></p>
        <h2>{yours ? `${n(yours)} need you. ${rest ? `${n(rest)} don’t yet.` : ""}` : "Nothing needs you right now."}</h2>
      </header>
      <div className="qu-map">
        <div aria-hidden="true">{[...YOURS, "theirs", "quiet"].flatMap((p) => of(p as Pile)).map((r, i) => <i key={r.number} data-p={r.pile} style={{ animationDelay: `${Math.min(900, i * 4)}ms` }} />)}</div>
        <ul>{YOURS.filter((p) => of(p).length).map((p) => <li key={p}><button type="button" onClick={() => go(p)}><i data-p={p} />{NAMES[p][0]}<b>{of(p).length}</b></button></li>)}</ul>
      </div>
      {YOURS.map((p) => <Group key={p} pile={p} rows={of(p)} q={q} />)}
      <footer><p>{[of("theirs").length && `${n(of("theirs").length)} wait on their author`, of("quiet").length && `${n(of("quiet").length)} went quiet`, q.bots && `${n(q.bots)} ${q.bots === 1 ? "is" : "are"} from bots`].filter(Boolean).join(", ").replace(/^./, (c) => c.toUpperCase())}{rest || q.bots ? "." : ""}{q.total > q.rows.length + q.bots ? ` This is the ${n(q.rows.length + q.bots)} that changed most recently.` : ""} Nothing here comments, labels or closes for you.</p></footer>
    </article>
  );
}

function Group({ pile, rows, q }: { pile: Pile; rows: Waiting[]; q: Queue }) {
  const [all, setAll] = useState(false);
  if (!rows.length) return null;
  return (
    <section className="tn qu" id={`q-${pile}`}>
      <h3><i data-p={pile} aria-hidden="true" /><b>{NAMES[pile][0]}<small>{NAMES[pile][1]}</small></b><span>{rows.length}</span></h3>
      <div>
        <ul>{(all ? rows : rows.slice(0, FEW)).map((r, i) => <Line key={r.number} r={r} q={q} race={pile === "same" ? raceOf(q, r) : 0} first={raceOf(q, rows[i - 1]) !== raceOf(q, r)} />)}</ul>
        {!all && rows.length > FEW && <button type="button" className="found-more" onClick={() => setAll(true)}>Show {rows.length - FEW} more</button>}
      </div>
    </section>
  );
}

const raceOf = (q: Queue, r?: Waiting) => (r && q.same.find((s) => s.numbers.includes(r.number))?.issue) || 0;

function Line({ r, q, race, first }: { r: Waiting; q: Queue; race: number; first: boolean }) {
  const [copied, setCopied] = useState(false), note = noteFor(r, q);
  const copy = async () => { try { await navigator.clipboard.writeText(note!); setCopied(true); window.setTimeout(() => setCopied(false), 1600); } catch { setCopied(false); } };
  return (
    <li data-race={race && !first ? "" : undefined}>
      {race > 0 && first && <p className="qu-race">Fixing <a href={`https://github.com/${q.repo}/issues/${race}`} target="_blank" rel="noreferrer">#{race}</a></p>}
      <div><a href={r.url} target="_blank" rel="noreferrer"><strong>{r.title}</strong></a><p>#{r.number} by {r.author}. {r.pile === "merge" ? `Opened ${new Date(r.opened).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}.` : r.why}</p></div>
      <div className="qu-do"><a className="pg-line" href={`/review?pr=${q.repo}/pull/${r.number}`}>Check it</a>{note && <button type="button" className="pg-line" onClick={() => void copy()}>{copied ? "Copied" : "Copy a kind note"}</button>}</div>
    </li>
  );
}
