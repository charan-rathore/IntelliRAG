import { useEffect, useState } from "react";
import type { WebReply } from "@/lib/web-search/route.server";
import { Flags } from "@/components/ask/flags";
import { replyWith } from "@/lib/issue-question";
import { siteOf } from "@/lib/web-search/their-site";

type State = { status: "idle" } | { status: "looking" } | { status: "failed"; why: string } | { status: "done"; reply: WebReply };

let can: Promise<{ name: string | null; reads: boolean }> | undefined;
/** Asked once per visit. */
const whatWorks = () => (can ??= fetch("/api/web").then((r) => r.json() as Promise<WebReply>).then((r) => ({ name: r.provider, reads: !!r.reads })).catch(() => ({ name: null, reads: false })));
const homes = new Map<string, Promise<string | null>>();
/** The website a project names on its GitHub page. */
const homeOf = (repo: string) => {
  const had = homes.get(repo); if (had) return had;
  const now = fetch(`https://api.github.com/repos/${repo}`).then((r) => (r.ok ? (r.json() as Promise<{ homepage?: string | null }>) : null)).then((r) => siteOf(r?.homepage)).catch(() => null);
  homes.set(repo, now); return now;
};

const site = (url: string) => new URL(url).hostname.replace(/^www\./, "");

/** Offered when a project's files don't answer: its own website first, quoted, then the rest of the web, as links. */
export function WebAnswer({ repo, question }: { repo: string; question: string }) {
  const [name, setName] = useState<string | null>(null), [home, setHome] = useState<string | null>(null);
  const [state, setState] = useState<State>({ status: "idle" }), [copied, setCopied] = useState("");
  useEffect(() => { let here = true; void whatWorks().then(async (w) => { const h = w.name && w.reads ? await homeOf(repo) : null; if (here) { setHome(h); setName(w.name); } }); return () => { here = false; }; }, [repo]);
  if (!name) return null;

  const look = async () => {
    setState({ status: "looking" });
    try {
      const response = await fetch(`/api/web?${new URLSearchParams({ repo, q: question, ...(home ? { site: home } : {}) })}`);
      const body = (await response.json()) as WebReply & { error?: string };
      setState(response.ok ? { status: "done", reply: body } : { status: "failed", why: body.error ?? "The web search failed." });
    } catch {
      setState({ status: "failed", why: "The web search couldn't be reached." });
    }
  };
  const reply = state.status === "done" ? state.reply : null, from = reply?.site, line = from?.answer;
  const copy = async (what: string, text: string) => { try { await navigator.clipboard.writeText(text); setCopied(what); window.setTimeout(() => setCopied(""), 1500); } catch { /* it can still be selected */ } };

  return (
    <div className="said-also" aria-live="polite">
      <h3>{line ? `${site(line.url)} says` : from ? `On ${from.host}` : home && !reply ? "Is it on their website?" : "What does the web say?"}</h3>
      {state.status === "idle" && <button type="button" className="pg-line said-web" onClick={() => void look()}>{home ? `Read ${home}` : `Search the web with ${name}`}</button>}
      {state.status === "looking" && <p className="said-src">{home ? `Finding the right page on ${home} and reading it` : `Searching with ${name}`}</p>}
      {state.status === "failed" && <p className="said-src">{state.why}</p>}
      {line && <>
        {line.quote && <p className="said-q"><Flags text={line.quote} /></p>}
        {line.code && <div className="said-code"><div><a href={line.link} target="_blank" rel="noreferrer">{line.heading ?? "The example there"}</a><button type="button" onClick={() => void copy("code", line.code!)}>{copied === "code" ? "Copied" : "Copy"}</button></div><pre><code>{line.code}</code></pre></div>}
        <p className="said-src"><a href={line.link} target="_blank" rel="noreferrer">See it on the page</a></p>
        <div className="said-do"><button type="button" className="pg-line" onClick={() => void copy("reply", replyWith(line))}>{copied === "reply" ? "Copied" : "Copy as a GitHub reply"}</button></div>
        {line.version && <p className="said-src">This page is about version {line.version.replace(/^v/i, "")}. Check that it's the one you use.</p>}
      </>}
      {reply && !line && <>
        {from && (from.pages ? <>
          <p className="said-src">I couldn't find one line on {from.host} that answers this. {from.pages.length > 1 ? "These pages are" : "This page is"} the closest.</p>
          <ul>{from.pages.map((page) => <li key={page.url}><a href={page.url} target="_blank" rel="noreferrer"><b>{page.title}</b><span>{page.url.replace(/^https?:\/\/(?:www\.)?/, "")}</span></a></li>)}</ul>
        </> : <p className="said-src">I found nothing about this on {from.host}.</p>)}
        {reply.hits.length ? <>
          <p className="said-src">Found with {name}. This isn't from the project's docs, so check it before you rely on it.</p>
          <ul>{reply.hits.map((hit) => <li key={hit.url}><a href={hit.url} target="_blank" rel="noreferrer nofollow"><b>{hit.title}</b><span>{site(hit.url)}{hit.snippet && `: ${hit.snippet}`}</span></a></li>)}</ul>
        </> : <p className="said-src">{from ? "Nothing useful on the rest of the web either." : "Nothing useful there either."}</p>}
      </>}
    </div>
  );
}
