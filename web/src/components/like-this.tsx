import { useEffect, useRef, useState } from "react";
import { forever, listOf } from "@/lib/kept";
import { likeThis, type Alike } from "@/lib/like-this";
import { githubApi } from "@/lib/rag/github";
import type { FileLead } from "@/lib/rag/issue-scout";
import { failed } from "./past-fixes";

type State = { is: "shut" } | { is: "reading" } | { is: "done"; past: Alike } | { is: "failed"; say: string };
const list = async <T,>(key: string, get: () => Promise<T>) => (await listOf<T>(`https://kept.invalid/${encodeURIComponent(key)}`, get))!;

/** Past fixes that sound like this issue. Asked for, because the first look costs fifteen of a visitor's sixty lookups. */
export function LikeThis({ repo, branch, number, leads, found }: { repo: string; branch: string; number: number; leads: FileLead[]; found: (past: Alike) => void }) {
  const [state, setState] = useState<State>({ is: "shut" }), ticket = useRef(0);
  useEffect(() => { ticket.current++; setState({ is: "shut" }); }, [repo, number]);
  async function look() {
    const mine = ++ticket.current; setState({ is: "reading" });
    const there = async (p: string) => (await fetch(`https://raw.githubusercontent.com/${repo}/${branch}/${p.split("/").map(encodeURIComponent).join("/")}`, { method: "HEAD", signal: AbortSignal.timeout(8_000) })).ok;
    const next: State = await likeThis(repo, number, leads, (p) => githubApi(p), { list, keep: forever, there }).then((past): State => ({ is: "done", past }), (e): State => ({ is: "failed", say: failed(e) }));
    if (ticket.current !== mine) return;
    setState(next);
    if (next.is === "done") found(next.past);
  }
  if (state.is !== "done") return (
    <section className="past" aria-live="polite">
      <button type="button" className="pg-line" disabled={state.is === "reading"} onClick={() => void look()}>{state.is === "reading" ? "Reading what was fixed before" : "Was something like this fixed before?"}</button>
      {state.is === "failed" && <p>{state.say}</p>}
    </section>
  );
  const { fixes, read } = state.past, count = read.toLocaleString("en-US"), added = state.past.leads.some((l) => l.strength === "past");
  return (
    <section className="past" aria-live="polite">
      <h3>{fixes.length ? "Past changes that sound like this" : "Nothing like it before"}</h3>
      <p>{fixes.length ? `The closest of the last ${count} changes, going by their words. Open one to see what a fix looks like here.${added ? " The files they touched are in the list above now." : ""}` : `None of the last ${count} changes sounds like this issue.`}</p>
      {fixes.length > 0 && <ul className="plan-files">{fixes.map((f) => <li key={f.sha}><a href={f.url} target="_blank" rel="noreferrer">{f.title}</a><span>Changed {f.files.length === 1 ? f.files[0] : `${f.files[0]} and ${f.files.length - 1} more`}</span></li>)}</ul>}
    </section>
  );
}
