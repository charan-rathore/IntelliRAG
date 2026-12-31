import { Held } from "@/components/held";
import { TellUs } from "@/components/tell-us";
import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { liftLine } from "@/components/landing/lift";
import { Cells } from "@/components/landing/squares/cells";
import { ask as asking } from "@/components/landing/squares/scenes";
import { Flags } from "@/components/ask/flags";
import { WebAnswer } from "@/components/ask/web-answer";
import { Branch, happen } from "@/components/landing/squares/branch";
import { Names, type Named } from "@/components/names";
import { ReadingFiles } from "@/components/reading";
import { SiteBar } from "@/components/site-bar";
import { SiteFoot } from "@/components/site-foot";
import type { Answer, Library, Thread } from "@/lib/ask-repo";
import { askAside, readAhead } from "@/lib/ask-aside";
import { issueIn, questionOf } from "@/lib/issue-question";
import { repoFrom } from "@/lib/landing-repo";
import { page, sharedAsk } from "@/lib/seo";
import { someOf } from "@/lib/repo-tree";

export const Route = createFileRoute("/ask")({
  head: ({ match }) => page({
    shared: sharedAsk(match.search),
    path: "/ask",
    title: "Ask any GitHub repo a question, get the line that answers it | IntelliRAG",
    description: "Type a public GitHub repo and ask it anything in plain words. It reads the README, contributing guide and docs in your browser, quotes the line that answers, and says so when the docs don't cover it.",
  }),
  component: Ask,
});

const RECENT = "intellirag.repos";
/** Real questions, each checked against the repo's docs. The last one has no answer there, and gets told so. */
const TRY = [
  ["psf/requests", "How do I set a timeout?"], ["ollama/ollama", "How do I change where models are stored?"], ["pytest-dev/pytest", "How do I skip a test?"], ["sindresorhus/p-queue", "Can I pause the queue?"],
  ["fastapi/fastapi", "How do I add CORS?"], ["vitejs/vite", "How do I set up a proxy for the dev server?"], ["sveltejs/svelte", "How do I run the tests?"], ["django/channels", "Does it support GraphQL?"],
] as const;
const COMMON = ["What does it do?", "How do I install it?", "How do I run the tests?", "How do I contribute?"];
const bare = (s: string) => s.replace(/\*\*|``?|\\$/g, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").trim();
type Loaded = { status: "none" } | { status: "looking"; asked: string } | { status: "reading"; repo: string; files: string[]; got: Set<string> } | { status: "failed"; repo: string; why?: "missing" | "empty" | "offline" } | { status: "ready"; lib: Library } | { status: "names"; asked: string; found: Named[] };

/** The repo and question on screen, so a refresh, a shared link and Back all show the same thing. */
function address(repo: string, q?: string) {
  const to = `/ask?${new URLSearchParams({ repo, ...(q ? { q } : {}) })}`;
  try { if (to !== window.location.pathname + window.location.search) window.history.pushState(window.history.state, "", to); } catch { /* the page still works without its own link */ }
}

function Ask() {
  const [repo, setRepo] = useState(""), [state, setState] = useState<Loaded>({ status: "none" }), [recent, setRecent] = useState<string[]>([]);
  const [question, setQuestion] = useState(""), [looking, setLooking] = useState(false), [asked, setAsked] = useState<Answer[]>([]), [at, setAt] = useState(0), [open, setOpen] = useState<{ path: string; line: number } | null>(null), [threads, setThreads] = useState<Record<string, Thread[] | "looking">>({});
  const box = useRef<HTMLInputElement>(null), ticket = useRef(0), lib = state.status === "ready" ? state.lib : null, answer = asked[at] ?? null;

  const ask = useCallback(async (text: string, from: Library, push = true) => {
    const issue = issueIn(text), same = issue?.repo.toLowerCase() === from.repo.toLowerCase();
    const q = ((same && (await questionOf(from.repo, issue!.number))) || text).trim().slice(0, 500); if (!/[\p{L}\p{N}]/u.test(q)) return; // "?" has nothing to look up
    const mine = ticket.current, slow = setTimeout(() => setLooking(true), 250), [{ askedBefore, fromGitHub }, read] = await Promise.all([import("@/lib/ask-repo"), askAside(from, q)]).finally(() => { clearTimeout(slow); setLooking(false); });
    if (ticket.current !== mine) return;
    let a = read;
    setAsked((all) => [a, ...all.filter((x) => x.question !== q)]); setAt(0); setQuestion(""); if (a.path) setOpen({ path: a.path, line: a.lines[0] ?? 1 });
    if (push) address(from.repo, q);
    if (read.live) {
      // What the files say is up already. GitHub adds to it when it answers.
      a = await fromGitHub(from, read);
      if (ticket.current !== mine) return;
      setAsked((all) => all.map((x) => (x === read ? a : x)));
    }
    if (a.outcome !== "found" || a.matched) {
      const key = `${from.repo}|${q}`;
      setThreads((t) => ({ ...t, [key]: "looking" }));
      const found = await askedBefore(from.repo, q); setThreads((t) => ({ ...t, [key]: found }));
    }
  }, []);

  const load = useCallback(async (text: string, first?: string, push = true) => {
    const name = repoFrom(text), mine = ++ticket.current;
    if (!name) {
      // "react" is how people say it. Nobody new to GitHub knows to write facebook/react.
      const said = text.trim(); if (!/^[\w .-]{2,60}$/.test(said)) return setState({ status: "failed", repo: text });
      setState({ status: "looking", asked: said });
      const { projectsNamed } = await import("@/lib/rag/issue-scout.browser"), found = await projectsNamed(said);
      if (ticket.current !== mine) return;
      // The question waits in its box, where it can still be changed.
      if (first) setQuestion((q) => q || first);
      return setState(found.length ? { status: "names", asked: said, found } : { status: "failed", repo: text });
    }
    setRepo(name); setAsked([]); setAt(0); setOpen(null); setState({ status: "reading", repo: name, files: [], got: new Set() });
    const { readRepo, Unreadable } = await import("@/lib/ask-repo"), got = await readRepo(name, (files, got) => { if (ticket.current === mine) setState((s) => (s.status !== "reading" ? s : got ? { ...s, got: new Set(s.got).add(got) } : { ...s, files })); }).catch((e: unknown) => (e instanceof Unreadable ? e.why : ("offline" as const)));
    if (ticket.current !== mine) return;
    if (typeof got === "string") happen("error");
    if (typeof got === "string") return setState({ status: "failed", repo: name, why: got });
    setState({ status: "ready", lib: got }); setOpen({ path: got.docs[0]!.path, line: 1 });
    setRecent((was) => { const next = [name, ...was.filter((r) => r.toLowerCase() !== name.toLowerCase())].slice(0, 6); try { window.localStorage.setItem(RECENT, JSON.stringify(next)); } catch { /* lasts as long as the page */ } return next; });
    // An issue link opens its repo with the issue's own question asked.
    const pasted = first ? null : issueIn(text), wanted = first ?? (pasted ? ((await questionOf(name, pasted.number)) ?? undefined) : undefined);
    if (ticket.current !== mine) return;
    if (push) address(name, wanted);
    if (wanted) void ask(wanted, got, false); else { readAhead(got); box.current?.focus({ preventScroll: true }); }
  }, [ask]);

  const now = useRef({ lib, asked }); now.current = { lib, asked };
  useEffect(() => {
    try { const r = JSON.parse(window.localStorage.getItem(RECENT) ?? "[]") as unknown; if (Array.isArray(r)) setRecent(r.filter((x): x is string => typeof x === "string" && !!repoFrom(x)).slice(0, 6)); } catch { /* none yet */ }
    const read = () => {
      const p = new URL(window.location.href).searchParams, from = p.get("repo")?.slice(0, 200), q = p.get("q")?.slice(0, 500), { lib: has, asked: before } = now.current;
      if (!from) { ticket.current += 1; setRepo(""); setQuestion(""); return setState({ status: "none" }); }
      if (!has || has.repo.toLowerCase() !== repoFrom(from)?.toLowerCase()) { setRepo(from); return void load(from, q ?? undefined, false); }
      const i = q ? before.findIndex((x) => x.question === q) : -1;
      if (i >= 0) { setAt(i); if (before[i]!.path) setOpen({ path: before[i]!.path!, line: before[i]!.lines[0] ?? 1 }); } else if (q) void ask(q, has, false);
    };
    if (new URL(window.location.href).searchParams.has("repo")) read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, [load, ask]);

  // The file has scrolled to the line by now (Reader's effect runs first), so the line can leave it and land as the answer.
  const desk = useRef<HTMLElement>(null);
  useEffect(() => {
    const said = desk.current?.querySelector<HTMLElement>(".said"), quote = said?.querySelector<HTMLElement>(".said-q") ?? null;
    if (!said || !quote) return;
    const entering = said.getAnimations(); entering.forEach((a) => a.finish());
    if (!liftLine(desk.current!.querySelector(".read li[data-hit]"), quote)) return entering.forEach((a) => { a.currentTime = 0; a.play(); });
    [...said.children].forEach((el) => { if (el !== quote && el.tagName !== "H2") el.animate([{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }], { duration: 320, delay: 560, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "backwards" }); });
  }, [answer?.question, answer?.path]);

  const submit = (e: FormEvent) => { e.preventDefault(); if (lib) void ask(question, lib); };
  const choose = (path: string, line = 1) => setOpen({ path, line });
  const known = threads[`${lib?.repo}|${answer?.question}`];

  if (state.status === "none" || state.status === "failed" || state.status === "looking" || state.status === "names") return (
    <div className="pg">
      <Branch tale="ask" />
      <SiteBar at="ask" action={<a className="bar-go" href="/issues">Find an issue</a>} />
      <main className="pg-in">
        <header className="pg-head">
          <div>
            <h1>Ask a whole repo.<br />Get the line back.</h1>
            <p>It reads the README, the docs and files like package.json, then quotes the line that answers you. If they don't say, it tells you.</p>
          </div>
          <Cells scene={asking} still={6} className="pg-count" label="A question is typed, the docs are read, and one line stays lit." />
        </header>
        <div className="find">
          <form data-stage className="find-form" data-ask onSubmit={(e) => { e.preventDefault(); void load(repo, question || undefined); }}>
            <div className="find-fields">
              <label><span>Public repo <em>or an issue</em></span><input value={repo} onChange={(e) => setRepo(e.target.value)} required placeholder="react, owner/name or an issue link" autoComplete="off" spellCheck={false} /></label>
              <label><span>Your question <em>optional, or ask once it's open</em></span><input value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="How do I run the tests?" autoComplete="off" /></label>
              <button type="submit" className="pg-go" disabled={state.status === "looking"}>{state.status === "looking" ? "Looking it up…" : "Open repo"}</button>
              <p className="find-check">The reading happens in your browser. Nothing is stored on our side.</p>
            </div>
          </form>
          {state.status === "failed" && <p role="alert" className="find-bad">{state.why === "missing" ? `GitHub has no public repo called ${state.repo}. Check the spelling. If it's private, it can't be read here.` : state.why === "empty" ? `${state.repo} is there, but it has nothing to read yet.` : state.why === "offline" ? `GitHub didn't answer, so ${state.repo} couldn't be read. Try again in a minute.` : `${state.repo ? `"${state.repo.slice(0, 80)}" isn't a repo. ` : ""}Type a public repo as owner/name, or paste its GitHub link.`}</p>}
          {state.status === "names" && <div className="find-main" aria-live="polite"><Names asked={state.asked} found={state.found} go={(r) => void load(r, question || undefined)} /></div>}
          <section className="start asks" aria-labelledby="asks-h">
            <div className="start-top"><h2 id="asks-h">Or open one of these questions</h2>{recent.length > 0 && <div role="group" aria-label="Repos you opened before">{recent.slice(0, 4).map((r) => <button key={r} type="button" onClick={() => void load(r)}>{r}</button>)}</div>}</div>
            <ul>{TRY.map(([r, q]) => <li key={r}><button type="button" onClick={() => void load(r, q)}><i className="gh" aria-hidden="true" /><em>{r.split("/")[1]}</em><b>{q}</b></button></li>)}</ul>
            <Held of="li button" />
          </section>
        </div>
      </main>
      <SiteFoot />
    </div>
  );

  return (
    <div className="pg pg-app">
      <SiteBar at="ask" action={<a className="bar-go" href={lib ? `/issues?repo=${encodeURIComponent(lib.repo)}` : "/issues"}>{lib ? "Fix an issue here" : "Find an issue"}</a>} />
      <main ref={desk} className="desk" data-open={lib ? true : undefined}>
        <h1 className="sr-only">Ask any GitHub repo a question</h1>
        {lib && <aside className="side" aria-label="Repository">
          <form className="side-repo" onSubmit={(e) => { e.preventDefault(); void load(repo); }}>
            <i className="gh" aria-hidden="true" />
            <input aria-label="Repository" value={repo} onChange={(e) => setRepo(e.target.value)} placeholder="owner/name or a link" autoComplete="off" spellCheck={false} />
            <button type="submit" aria-label="Open this repo"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h9M8.500 4.500 12 8l-3.500 3.500" /></svg></button>
          </form>
          <>
            <p className="side-sum">{lib.docs.length} {lib.docs.length === 1 ? "doc" : "docs"} read{lib.left ? `, ${lib.left} more not read` : ""}</p>
            {lib.limited && <p className="side-sum">GitHub's hourly limit is up, so only the usual files were read. Open it again later for the rest.</p>}
            {lib.older && <p className="side-sum">Docs for older versions ({someOf(lib.older.map((o) => o.version))}) are left out.</p>}
            {lib.unlisted && <p className="side-sum">This repo is so big that GitHub didn't list all of it. Missing: files in {someOf(lib.unlisted)}.</p>}
            <Files lib={lib} open={open?.path ?? null} cited={answer?.path ?? null} also={answer?.also.map((a) => a.path) ?? []} choose={choose} />
          </>
          {asked.length > 1 && <div className="side-more"><h2>Asked here</h2><ul>{asked.map((a, i) => <li key={a.question}><button type="button" aria-current={i === at || undefined} data-no={a.outcome === "refused" || undefined} onClick={() => { setAt(i); address(lib.repo, a.question); if (a.path) choose(a.path, a.lines[0]); }}>{a.question}</button></li>)}</ul></div>}
          {recent.length > 1 && <div className="side-more"><h2>Your repos</h2><ul>{recent.filter((r) => r !== lib?.repo).map((r) => <li key={r}><button type="button" onClick={() => void load(r)}>{r}</button></li>)}</ul></div>}
        </aside>}

        <section className="talk" aria-live="polite">
          {lib ? <>
            <form className="talk-box" onSubmit={submit}><input ref={box} aria-label="Question" value={question} onChange={(e) => setQuestion(e.target.value)} placeholder={`Ask ${lib.repo.split("/")[1]} anything`} autoComplete="off" /><button type="submit" className="pg-go">Ask</button></form>
            {looking && <p className="talk-wait">Looking through {lib.docs.length} docs</p>}
            {answer ? <Said key={answer.question} answer={answer} lib={lib} threads={known} choose={choose} next={COMMON.filter((q) => !asked.some((a) => a.question === q)).slice(0, 3)} ask={(q) => void ask(q, lib)} /> : <div className="talk-start"><h2>What do you want to know?</h2><ul>{COMMON.map((q) => <li key={q}><button type="button" onClick={() => void ask(q, lib)}>{q}</button></li>)}</ul></div>}
          </> : state.status === "reading" ? (
            <ReadingFiles title={`Reading ${state.repo}`} say={state.files.length ? `${state.got.size} of ${state.files.length} files` : "Finding its docs"} files={state.files} got={state.got} />
          ) : null}
        </section>

        {lib && open && <Reader lib={lib} path={open.path} line={open.line} hits={answer?.path === open.path ? answer.lines : []} />}
      </main>
    </div>
  );
}

/** The docs as GitHub shows a repo: folders, then files. A square lights on the ones the answer came from. */
function Files({ lib, open, cited, also, choose }: { lib: Library; open: string | null; cited: string | null; also: string[]; choose: (p: string) => void }) {
  const folders = useMemo(() => { const by = new Map<string, string[]>(); for (const d of cited && !lib.docs.some((x) => x.path === cited) ? [...lib.docs, { path: cited }] : lib.docs) { const cut = d.path.lastIndexOf("/"), dir = cut < 0 ? "" : d.path.slice(0, cut); by.set(dir, [...(by.get(dir) ?? []), d.path]); } return [...by].sort(([a], [b]) => a.localeCompare(b)); }, [lib, cited]);
  const file = (p: string) => <li key={p}><button type="button" title={p} aria-current={p === open || undefined} data-cited={p === cited ? "yes" : also.includes(p) ? "also" : undefined} onClick={() => choose(p)}>{p.split("/").pop()}</button></li>;
  return <nav className="files" aria-label="Docs in this repo">{folders.map(([dir, files]) => dir ? <details key={`${dir}${files.includes(cited ?? "") || files.includes(open ?? "")}`} open={folders.length < 5 || files.includes(cited ?? "") || files.includes(open ?? "") || undefined}><summary>{dir}<span>{files.length}</span></summary><ul>{files.map(file)}</ul></details> : <ul key="root">{files.map(file)}</ul>)}</nav>;
}

function Said({ answer, lib, threads, choose, next, ask }: { next: string[]; ask: (q: string) => void; answer: Answer; lib: Library; threads: Thread[] | "looking" | undefined; choose: (p: string, l?: number) => void }) {
  const [copied, setCopied] = useState("");
  const copy = async (what: string, text: string) => { try { await navigator.clipboard.writeText(text); setCopied(what); window.setTimeout(() => setCopied(""), 1500); } catch { setCopied(""); } };
  const link = answer.path && `https://github.com/${lib.repo}/blob/HEAD/${answer.path}?plain=1#L${answer.lines[0] ?? 1}`, quotes = answer.quotes.map((q) => bare(q.text));
  // A no covers only what was read.
  const part = lib.left > 0 || !!lib.limited || !!lib.unlisted;
  return (
    <article className="said">
      <h2>{answer.question}</h2>
      {answer.outcome === "close" && <p className="said-src">The docs don't answer this directly. The closest line they have:</p>}
      {answer.outcome !== "refused" ? <>
        {quotes.map((q, i) => <p key={i} className="said-q" data-code={/^(?:[$>]|(?:python3? -m )?(?:pip3?|npm|pnpm|yarn|cargo|go|brew|gem|uv|conda|git|docker|make|just|npx) |pytest|tox|nox)/.test(q) || undefined}><Flags text={q} /></p>)}
        {(answer.path || !answer.note) && <p className="said-src">Quoted from {answer.path ? <button type="button" onClick={() => choose(answer.path!, answer.lines[0])}>{answer.path}{answer.lines[0] ? `, line ${answer.lines[0]}` : ""}</button> : "the docs"}</p>}
        {answer.note && <p className="said-src">{answer.note.replace(/\.$/, "")}. {answer.link && <a href={answer.link.url} target="_blank" rel="noreferrer">{answer.link.text}</a>}</p>}
        {answer.matched && <p className="said-src">Found by matching your words, so check that it fits.</p>}
        {answer.example && <div className="said-code"><div><button type="button" onClick={() => choose(answer.path!, answer.example!.line)}>The docs show it like this</button><button type="button" onClick={() => void copy("code", answer.example!.code)}>{copied === "code" ? "Copied" : "Copy"}</button></div><pre><code>{answer.example.code}</code></pre></div>}
        {answer.outcome === "found" && <div className="said-do">
          <button type="button" className="pg-line" onClick={() => void copy("reply", `> ${quotes.join("\n> ")}\n\n${link ? `[${answer.path}, line ${answer.lines[0]}](${link})` : lib.repo}`)}>{copied === "reply" ? "Copied" : "Copy as a GitHub reply"}</button>
          <button type="button" className="pg-line" onClick={() => void copy("link", window.location.href)}>{copied === "link" ? "Copied" : "Copy link to this answer"}</button>
        </div>}
        {answer.also.length > 0 && <div className="said-also"><h3>Also look at</h3><ul>{answer.also.map((a) => <li key={`${a.path}${a.line}`}><button type="button" onClick={() => choose(a.path, a.line)}><b>{bare(a.heading?.split(" > ").pop() ?? a.path.split("/").pop()!)}</b><span>{a.path}</span></button></li>)}</ul></div>}
      </> : <>
        <p className="said-no" role={answer.live && !answer.link ? "status" : undefined}>{answer.live && !answer.link ? "Asking GitHub" : answer.language ? `These docs aren't in ${answer.language}, so your words can't be looked up in them.` : answer.note ? answer.note : answer.absent.length ? <>{part ? "The docs read here" : "The docs"} never mention <q>{answer.absent[0]}</q>.</> : part ? "The docs read here don't say." : "The repo's docs don't say."}</p>
        {(!answer.live || answer.link) && <p className="said-src">{answer.link ? <a href={answer.link.url} target="_blank" rel="noreferrer">{answer.link.text}</a> : answer.language ? "Ask the same thing in English, or in the language the docs use." : part ? `Only ${lib.docs.length === 1 ? "one doc was" : `${lib.docs.length} docs were`} read${lib.left ? `, and ${lib.left} more weren't` : ""}, so the answer may be in the rest.` : `${lib.docs.length === 1 ? "Its one doc was" : `All ${lib.docs.length} docs were`} checked, so you get a no instead of a guess.`}</p>}
      </>}
      {/* Their own website comes before asking anyone: the maintainers would point there too. */}
      {(answer.outcome !== "found" || answer.matched) && !answer.language && !(answer.live && !answer.link) && <WebAnswer key={answer.question} repo={lib.repo} question={answer.question} />}
      {!answer.language && ((answer.outcome !== "found" && !(answer.live && !answer.link)) || (answer.matched && Array.isArray(threads) && threads.length > 0)) && <div className="said-also">
          <h3>Has anyone asked?</h3>
          {threads === "looking" || threads === undefined ? <p className="said-src">Looking through the issues</p> : threads.length ? <ul>{threads.map((t) => <li key={t.number}><a href={t.url} target="_blank" rel="noreferrer"><b>{t.title}</b><span>{t.pull ? "Pull request" : "Issue"} #{t.number}, {t.open ? "open" : "closed"}</span></a></li>)}</ul>
            : <p className="said-src">Nothing similar in the issues. <a href={`https://github.com/${lib.repo}/issues/new/choose`} target="_blank" rel="noreferrer">Ask the maintainers</a>, and you may have found their next docs fix.</p>}
        </div>}
      {next.length > 0 && <div className="said-next"><h3>Ask next</h3><ul>{next.map((q) => <li key={q}><button type="button" onClick={() => ask(q)}>{q}</button></li>)}</ul></div>}
      <p className="said-src">Want to help with {lib.repo.split("/")[1]}? <a href={`/issues?repo=${encodeURIComponent(lib.repo)}`}>Find an issue nobody is working on</a></p>
      {!(answer.live && !answer.link) && <TellUs repo={lib.repo} said={`Asked "${answer.question}". ${answer.outcome === "found" ? "It answered" : "It said the docs don't cover it"}.`} />}
    </article>
  );
}

function Reader({ lib, path, line, hits }: { lib: Library; path: string; line: number; hits: number[] }) {
  const doc = lib.docs.find((d) => d.path === path) ?? lib.project?.files.find((d) => d.path === path), list = useRef<HTMLOListElement>(null), rows = useMemo(() => doc?.text.split("\n") ?? [], [doc]), lit = new Set(hits);
  // Long files are drawn around the line that matters; the rest is one press away.
  const [span, setSpan] = useState(600), from = Math.max(0, Math.min(line - 200, rows.length - span)), to = Math.min(rows.length, from + span);
  useEffect(() => { setSpan(600); }, [path]);
  useEffect(() => { const el = list.current, row = el?.querySelector<HTMLElement>(`[data-n="${line}"]`); if (el && row) el.scrollTop = line < 4 ? 0 : row.offsetTop - el.clientHeight * 0.3; }, [path, line, hits]);
  if (!doc) return null;
  return (
    <section className="read" aria-label={path}>
      <header><i className="gh" aria-hidden="true" /><span>{path}</span><a href={`https://github.com/${lib.repo}/blob/HEAD/${path}?plain=1#L${line}`} target="_blank" rel="noreferrer">Open on GitHub</a></header>
      <ol ref={list} tabIndex={0}>
        {rows.slice(from, to).map((t, i) => { const n = from + i + 1; return <li key={n} data-n={n} data-hit={lit.has(n) || undefined} data-head={/^#{1,6} /.test(t) || undefined}><b>{n}</b><span>{t || " "}</span></li>; })}
        {to - from < rows.length && <li className="read-all"><button type="button" onClick={() => setSpan(rows.length)}>Show all {rows.length.toLocaleString("en-US")} lines</button></li>}
      </ol>
    </section>
  );
}
