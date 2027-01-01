import { useEffect, useRef, useState } from "react";
import { forever } from "@/lib/kept";
import { pastFixes, saysPast, type Past } from "@/lib/past-fixes";
import { GithubApiError, githubApi } from "@/lib/rag/github";

type State = { is: "shut" } | { is: "reading" } | { is: "done"; past: Past } | { is: "failed"; say: string };
export const failed = (e: unknown) => (e instanceof GithubApiError && e.status === 404 ? "GitHub has no history at that address." : e instanceof GithubApiError && (e.status === 403 || e.status === 429) ? "GitHub allows sixty lookups an hour from one address, and yours are used up. Try again in a bit." : "GitHub didn't answer. Try again in a minute.");

/** Which test goes with this file, from what people changed together. Asked for, because it costs eleven of a visitor's sixty lookups. */
export function PastFixes({ repo, branch, path, named, ask, found }: { repo: string; branch: string; path: string; named?: string | null; ask: string; /** Told the likeliest test, so the rest of the page can agree. */ found?: (test: string) => void }) {
  const [state, setState] = useState<State>({ is: "shut" }), ticket = useRef(0);
  useEffect(() => { ticket.current++; setState({ is: "shut" }); }, [repo, path]);
  async function look() {
    const mine = ++ticket.current; setState({ is: "reading" });
    const next: State = await pastFixes(repo, path, (p) => githubApi(p), forever, named ?? null).then((past): State => ({ is: "done", past }), (e): State => ({ is: "failed", say: failed(e) }));
    if (ticket.current !== mine) return;
    setState(next);
    if (next.is === "done" && next.past.tests[0]) found?.(next.past.tests[0].path);
  }
  const at = (p: string, kind = "blob") => `https://github.com/${repo}/${kind}/${branch}/${p.split("/").map(encodeURIComponent).join("/")}`;
  return (
    <section className="past" aria-live="polite">
      {state.is === "done" ? <Done past={state.past} at={at} /> : (
        <button type="button" className="pg-line" disabled={state.is === "reading"} onClick={() => void look()}>{state.is === "reading" ? "Reading its last ten changes" : ask}</button>
      )}
      {state.is === "failed" && <p>{state.say}</p>}
    </section>
  );
}

function Done({ past, at }: { past: Past; at: (p: string) => string }) {
  const said = saysPast(past);
  return (
    <>
      <h3>{past.tests.length > 1 ? "The tests that go with it" : past.tests.length ? "The test that goes with it" : "How it was tested before"}</h3>
      <p>{said.head}{past.tests.length > 1 && " Likeliest first: recent and smaller changes count for more."}</p>
      {past.tests.length > 0 && <ul className="plan-files">{past.tests.map((t) => <li key={t.path}><a href={at(t.path)} target="_blank" rel="noreferrer">{t.path}</a><span>{t.times ? `Changed with it ${t.times === 1 ? "once" : `${t.times} times`}` : "Its name is close. None of those changes touched it"}</span></li>)}</ul>}
      {past.example && <p className="plan-test">Read one first: <a href={past.example.url} target="_blank" rel="noreferrer">{past.example.title}</a> ({past.example.files} files)</p>}
      {said.notes && past.notes && <p className="plan-test">{said.notes} <a href={at(past.notes.path)} target="_blank" rel="noreferrer">{past.notes.path}</a></p>}
    </>
  );
}
