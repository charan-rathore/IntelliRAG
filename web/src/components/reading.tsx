/**
 * What a page shows while it reads: the thing being read, in the shape the answer will take.
 * Everything here came back from GitHub a moment ago. Nothing is made up to fill the wait.
 */
import { useEffect, useState } from "react";
import type { ScoutResult } from "@/lib/rag/issue-scout-run";

type Peek = { issues: Array<{ number: number; title: string }>; pulls: number; pairs: Array<{ number: number; title: string; by: string; pull: number; url: string }>; more: boolean };
type Raw = { number: number; title: string; body: string | null; html_url: string; user: { login: string } | null; pull_request?: unknown };

/** One look at the newest hundred, straight from the visitor's browser. When GitHub won't answer, the page says less. */
async function peekAt(repo: string, signal: AbortSignal): Promise<Peek | null> {
  const res = await fetch(`https://api.github.com/repos/${repo}/issues?state=open&per_page=100&sort=updated`, { signal }).catch(() => null);
  if (!res?.ok) return null;
  const [all, { issuesFixedBy }] = await Promise.all([res.json() as Promise<Raw[]>, import("@/lib/rag/issue-scout")]);
  const issues = all.filter((i) => !i.pull_request), titled = new Map(issues.map((i) => [i.number, i.title])), taken = new Set<number>();
  const pairs = all.filter((p) => p.pull_request).flatMap((p) => issuesFixedBy(p).filter((n) => titled.has(n) && !taken.has(n) && taken.add(n)).map((n) => ({ number: n, title: titled.get(n)!, by: p.user?.login ?? "someone", pull: p.number, url: p.html_url })));
  return { issues, pulls: all.length - issues.length, pairs, more: all.length === 100 };
}

const plain = (t: string) => t.replace(/`/g, "");
const Bones = ({ n }: { n: number }) => <>{Array.from({ length: n }, (_, i) => <li key={i} className="rd-bone" aria-hidden="true"><i /><i /></li>)}</>;

/** The issues page while it works: the list fills first, then who is already fixing what. */
export function ReadingIssues({ what }: { what: string }) {
  const [peek, setPeek] = useState<Peek | null | undefined>(undefined), named = /^[^/\s]+\/[^/\s]+$/.test(what);
  useEffect(() => {
    setPeek(undefined);
    if (!named) return;
    const stop = new AbortController();
    peekAt(what, stop.signal).then((p) => { if (!stop.signal.aborted) setPeek(p); }, () => { if (!stop.signal.aborted) setPeek(null); });
    return () => stop.abort();
  }, [what, named]);
  const taken = new Set(peek?.pairs.map((p) => p.number)), free = peek ? peek.issues.length - taken.size : 0;
  return (
    <div className="mac found-win rd">
      <div className="mac-bar"><i aria-hidden="true"><b /><b /><b /></i><span>{what} / issues</span></div>
      <div className="found-two">
        <ol className="rd-list" aria-hidden="true">{peek ? peek.issues.slice(0, peek.pairs.length > 3 ? 8 : 6).map((i) => <li key={i.number} data-taken={taken.has(i.number) || undefined}><b>{plain(i.title)}</b><em>#{i.number}{taken.has(i.number) ? ", has a pull request" : ""}</em></li>) : <Bones n={7} />}</ol>
        <div className="rd-main">
          <h2>Reading {what}</h2>
          <dl className="rd-steps">
            <div data-done={peek ? "" : undefined}><dt>{peek ? <>{peek.issues.length}{peek.more ? "+" : ""}</> : "…"}</dt><dd>open issues{peek?.more ? " so far" : ""}</dd></div>
            <div data-done={peek ? "" : undefined}><dt>{peek ? <>{peek.pulls}{peek.more ? "+" : ""}</> : "…"}</dt><dd>pull requests waiting{peek?.more ? " so far" : ""}</dd></div>
            <div data-now={peek ? "" : undefined}><dt>{peek ? <>{free}{peek.more ? "+" : ""}</> : "…"}</dt><dd>left to check{peek && <span>: their comments, then the code</span>}</dd></div>
          </dl>
          {peek && peek.pairs.length > 0 ? <>
            <h3>Leave these out, someone has a fix waiting</h3>
            <ul className="rd-pairs">{peek.pairs.slice(0, 6).map((p) => <li key={p.number}><span>{plain(p.title)} <em>#{p.number}</em></span><i aria-hidden="true" /><a href={p.url} target="_blank" rel="noreferrer">#{p.pull} by {p.by}</a></li>)}</ul>
          </> : peek && !peek.issues.length ? <p className="rd-say">No open issues on GitHub. Looking for where this project keeps them.</p> : peek ? <p className="rd-say">None of the newest ones has a pull request that names it. Next, the comments: people often claim an issue there and nowhere else.</p>
            : peek === null ? <p className="rd-say">Open issues first, then open pull requests, then the comments and the code. Usually under ten seconds.</p>
            : <ul className="rd-pairs"><Bones n={4} /></ul>}
        </div>
      </div>
    </div>
  );
}

/** The files a page is reading, by name, each lit once it's in. */
export function ReadingFiles({ title, say, files, got }: { title: string; say: string; files: string[]; got?: ReadonlySet<string> }) {
  const most = 96, shown = files.slice(0, most);
  return (
    <div className="rd-files" role="status">
      <p>{title}</p><span>{say}</span>
      <ul aria-hidden="true">{shown.length ? shown.map((f) => { const cut = f.lastIndexOf("/") + 1; return <li key={f} title={f} data-on={!got || got.has(f) || undefined}><i>{f.slice(0, cut)}</i>{f.slice(cut)}</li>; }) : <Bones n={24} />}</ul>
      {files.length > most && <span>and {files.length - most} more</span>}
    </div>
  );
}

/** Under the list of issues: what usually happens to a stranger's pull request here. */
export function Treatment({ result: { welcome: w } }: { result: ScoutResult }) {
  if (!w) return null;
  return (
    <div className="treat">
      <h3>Will yours get merged?</h3>
      {w.mood !== "few" && <div className="treat-bar" data-mood={w.mood} aria-hidden="true"><i style={{ width: `${(100 * w.merged) / w.outside}%` }} /></div>}
      <p>{w.say}</p>
    </div>
  );
}
