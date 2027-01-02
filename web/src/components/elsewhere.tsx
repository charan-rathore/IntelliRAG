import { useEffect, useRef, useState } from "react";
import { homeOf, lookElsewhere, type Found, type Link, type Stop, type Told } from "@/lib/elsewhere";
import { githubApi } from "@/lib/rag/github";
import { failed } from "./past-fixes";

const get = async (url: string): Promise<unknown> => { const r = await fetch(url, { signal: AbortSignal.timeout(8_000) }); if (!r.ok) throw new Error(String(r.status)); return r.json(); };
type State = { is: "shut" } | { is: "reading" } | { is: "done"; found: Found } | { is: "failed"; say: string };
const ENDED: Record<Told["state"], string> = { open: "Still open", closed: "Closed", merged: "Merged" };
const Rows = ({ of }: { of: Told[] }) => <ul className="plan-files">{of.map((t) => <li key={t.url}><a href={t.url} target="_blank" rel="noreferrer">{t.title}</a><span>{ENDED[t.state]}, {t.repo} #{t.number}</span></li>)}</ul>;

/**
 * A bug met here can live in a package this project only uses. Says so when the report's own trace stops there, and
 * looks for it in that project when asked: that costs up to six of a visitor's sixty lookups. Finding its address costs none.
 */
export function ElsewhereToo({ repo, number, stop, links }: { repo: string; number: number; stop: Stop | null; links: Link[] }) {
  const [home, setHome] = useState<string | null | undefined>(undefined), [state, setState] = useState<State>({ is: "shut" }), ticket = useRef(0);
  useEffect(() => {
    const mine = ++ticket.current; setState({ is: "shut" }); setHome(undefined);
    if (stop) void homeOf(stop, get).catch(() => null).then((h) => { if (ticket.current === mine) setHome(h); });
  }, [repo, number]); // eslint-disable-line react-hooks/exhaustive-deps -- the same issue is the same stop
  // A package whose address is this very project is this project, installed.
  const at = stop && home !== undefined && home?.toLowerCase() !== repo.toLowerCase() ? stop : null;
  if (!at && (!links.length || (stop && home === undefined))) return null;
  async function look() {
    const mine = ++ticket.current; setState({ is: "reading" });
    const next: State = await lookElsewhere(repo, number, at, links, (p) => githubApi(p), get).then((found): State => ({ is: "done", found }), (e): State => ({ is: "failed", say: failed(e) }));
    if (ticket.current === mine) setState(next);
  }
  const here = repo.split("/")[1], found = state.is === "done" ? state.found : null, closed = found && [...found.same, ...found.linked].some((t) => t.state !== "open");
  return (
    <section className="past" aria-live="polite">
      <h3>{at ? `The error stops inside ${at.name}, not ${here}` : "It points to another project"}</h3>
      {at ? <p>The last step is <code>{at.file}</code>, line {at.line}. {home ? <><a href={`https://github.com/${home}`} target="_blank" rel="noreferrer">{home}</a> is a project of its own. </> : "That's a package of its own. "}The bug may be there, or {here} may be calling it wrong{at.ours ? <> from <code>{at.ours}</code></> : null}.</p>
        : <p>The report links to {links.map((l) => `${l.repo} #${l.number}`).join(" and ")}. If that's where the cause is, a fix here can't solve it.</p>}
      {!found && (home || links.length > 0) && <button type="button" className="pg-line" disabled={state.is === "reading"} onClick={() => void look()}>{state.is === "reading" ? "Looking there" : at && home ? `Does ${at.name} know about it?` : "How did that end?"}</button>}
      {state.is === "failed" && <p>{state.say}</p>}
      {found && found.same.length > 0 && <><p>Reports there that show the same error. The cause can still differ, so read before you trust.</p><Rows of={found.same} /></>}
      {found && found.linked.length > 0 && <><p>Linked from this thread:</p><Rows of={found.linked} /></>}
      {found && !found.same.length && !found.linked.length && <p>{found.home && found.searched ? <>We didn't find this exact error among their issues. <a href={`https://github.com/${found.home}/issues?${new URLSearchParams({ q: `is:issue ${found.searched}` })}`} target="_blank" rel="noreferrer">Look with your own words</a>.</> : "The thread doesn't link to a report there, and there was no error message to search for."}</p>}
      {closed && at && <p className="plan-test">One is closed. Check whether the newest {at.name} still breaks before you write anything.</p>}
    </section>
  );
}
