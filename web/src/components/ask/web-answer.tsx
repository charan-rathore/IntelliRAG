import { useEffect, useState } from "react";
import type { WebReply } from "@/lib/web-search/route.server";

type State = { status: "idle" } | { status: "looking" } | { status: "failed"; why: string } | { status: "done"; reply: WebReply };

let provider: Promise<string | null> | undefined;
/** Asked once per visit. */
const whichProvider = () => (provider ??= fetch("/api/web").then((r) => r.json() as Promise<WebReply>).then((r) => r.provider).catch(() => null));

const site = (url: string) => new URL(url).hostname.replace(/^www\./, "");

/** Offered when a project's docs don't answer: what the web says, kept apart from what the project says. */
export function WebAnswer({ repo, question }: { repo: string; question: string }) {
  const [name, setName] = useState<string | null>(null);
  const [state, setState] = useState<State>({ status: "idle" });
  useEffect(() => { void whichProvider().then(setName); }, []);
  if (!name) return null;

  const look = async () => {
    setState({ status: "looking" });
    try {
      const response = await fetch(`/api/web?${new URLSearchParams({ repo, q: question })}`);
      const body = (await response.json()) as WebReply & { error?: string };
      setState(response.ok ? { status: "done", reply: body } : { status: "failed", why: body.error ?? "The web search failed." });
    } catch {
      setState({ status: "failed", why: "The web search couldn't be reached." });
    }
  };

  return (
    <div className="said-also" aria-live="polite">
      <h3>What does the web say?</h3>
      {state.status === "idle" && <button type="button" className="pg-line said-web" onClick={() => void look()}>Search the web with {name}</button>}
      {state.status === "looking" && <p className="said-src">Searching with {name}</p>}
      {state.status === "failed" && <p className="said-src">{state.why}</p>}
      {state.status === "done" && (state.reply.hits.length ? <>
        <p className="said-src">Found with {name}. This isn't from the project's docs, so check it before you rely on it.</p>
        <ul>{state.reply.hits.map((hit) => <li key={hit.url}><a href={hit.url} target="_blank" rel="noreferrer nofollow"><b>{hit.title}</b><span>{site(hit.url)}{hit.snippet && `: ${hit.snippet}`}</span></a></li>)}</ul>
      </> : <p className="said-src">Nothing useful there either.</p>)}
    </div>
  );
}
