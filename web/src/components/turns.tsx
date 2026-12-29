import type { Row } from "@/lib/whose-turn";

export type Turns = { person: string; total: number; read: Row[]; left: number; missed: number; piles: Array<{ repo: string; count: number }>; reading: boolean };

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** Somebody's open pull requests, split by who has to move next. */
export function TurnsList({ t, more }: { t: Turns; more: () => void }) {
  const yours = t.read.filter((r) => r.turn.who === "you"), theirs = t.read.filter((r) => r.turn.who === "them");
  if (!t.total) return <div data-stage className="rv tn-none"><h2>{t.person} has nothing open.</h2><p>No public pull request is waiting right now. <a href="/issues">Find something to fix</a></p></div>;
  return (
    <article data-stage className="rv" aria-label={`Open pull requests by ${t.person}`}>
      <header className="tn-head">
        <p>{t.person}<span>{t.total.toLocaleString("en-US")} open</span></p>
        <h2>{yours.length ? `${yours.length} of the ${t.read.length} read ${yours.length === 1 ? "is" : "are"} waiting on you.` : t.reading ? "Reading what people said last…" : !t.read.length ? "GitHub won't answer any more right now." : `Nothing is waiting on you in the ${t.read.length} read.`}</h2>
      </header>
      {t.piles.length > 0 && <p className="tn-pile">{t.piles.slice(0, 2).map((p) => `${p.count} are open in ${p.repo}`).join(", and ")}. Let some land before you open the next one there, and follow up on one of them, not all.</p>}
      <Group title="Your turn" rows={yours} />
      <Group title="Their turn" rows={theirs} />
      <footer>
        <p>{t.reading ? "Still reading…" : t.missed ? `${plural(t.missed, "pull request")} couldn't be read. GitHub allows sixty lookups an hour from one address, and it starts again within the hour.` : t.left ? `${t.left} more to read, the ones that changed longest ago.` : "That's all of them."}</p>
        {t.left > 0 && !t.reading && <button type="button" className="pg-go" onClick={more}>{t.missed ? "Try again" : `Read ${Math.min(10, t.left)} more`}</button>}
      </footer>
    </article>
  );
}

function Group({ title, rows }: { title: string; rows: Row[] }) {
  if (!rows.length) return null;
  return (
    <section className="tn" data-you={title === "Your turn" || undefined}>
      <h3>{title}<span>{rows.length}</span></h3>
      <ul>
        {rows.map((r) => (
          <li key={r.url}>
            <div><strong>{r.turn.what}</strong><p>{r.turn.why}</p></div>
            <a href={r.url} target="_blank" rel="noreferrer">{r.title}<small>{r.repo} #{r.number}</small></a>
          </li>
        ))}
      </ul>
    </section>
  );
}
