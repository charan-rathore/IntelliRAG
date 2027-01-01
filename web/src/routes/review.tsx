import { createFileRoute } from "@tanstack/react-router";
import { Fragment, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { PastFixes } from "@/components/past-fixes";
import { QueueList } from "@/components/queue-list";
import { ReviewMap } from "@/components/review-map";
import { Branch, happen } from "@/components/landing/squares/branch";
import { ReadingFiles } from "@/components/reading";
import { SayFirst } from "@/components/say-first";
import { SiteBar } from "@/components/site-bar";
import { SiteFoot } from "@/components/site-foot";
import { TurnsList, type Turns } from "@/components/turns";
import { familyOf, type Neighbours, type Place } from "@/lib/pr-review";
import { kindOf, NothingNew, pullFrom, pushedFrom, questions, readPull, readPushed, type Kind, type Pull, type Review } from "@/lib/pr-review-run";
import { projectFrom, readQueue, type Queue } from "@/lib/queue";
import { GithubApiError, githubApi } from "@/lib/rag/github";
import { REVIEW_EXAMPLE } from "@/lib/review-example";
import { page } from "@/lib/seo";
import { AT_ONCE, inOrder, openBy, personFrom, piles, turnOf, type Mine } from "@/lib/whose-turn";
import { TellUs } from "@/components/tell-us";

export const Route = createFileRoute("/review")({
  head: () => page({
    path: "/review",
    title: "Check a pull request against the whole repo | IntelliRAG",
    description: "Paste a GitHub pull request. See who tried the same issue before, what still calls the code it changed and what the repo already had. Or name a project and see which of its open pull requests need a decision.",
  }),
  component: ReviewPage,
});

type State = { status: "example" } | { status: "reading"; what: string; all?: boolean; queue?: number; title?: string; files?: string[] } | { status: "failed"; message: string } | { status: "done"; review: Review; why?: string } | { status: "turns"; turns: Turns; rest: Mine[] } | { status: "queue"; queue: Queue };
const REPO = "https://github.com/charan-rathore/IntelliRAG";

/** GitHub is asked from here, on the visitor's own allowance. Our server only reads the repo's archive. */
async function review(reading: Promise<Pull>, seen: (pull: Review) => void): Promise<{ review: Review; why?: string }> {
  const pull = await reading;
  seen({ ...pull, around: null });
  try {
    const res = await fetch("/api/review", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ repo: pull.from ?? pull.repo, head: pull.head, asked: pull.asked, touched: pull.touched.slice(0, 300) }), signal: AbortSignal.timeout(45_000) });
    const body = (await res.json()) as Neighbours & { error?: string };
    return res.ok ? { review: { ...pull, around: body } } : { review: { ...pull, around: null }, why: body.error };
  } catch { return { review: { ...pull, around: null }, why: "The rest of the repo couldn't be read. Try again in a minute." }; }
}
const WHY: Record<number, string> = { 404: "GitHub has nothing public at that address.", 403: "GitHub allows sixty lookups an hour from one address, and yours are used up. Try again in a bit.", 429: "GitHub allows sixty lookups an hour from one address, and yours are used up. Try again in a bit.", 504: "GitHub took too long to answer. Try again in a minute." };

function ReviewPage() {
  const [text, setText] = useState(""), [state, setState] = useState<State>({ status: "example" }), ticket = useRef(0), out = useRef<HTMLDivElement>(null);
  /** Reads the next few, and shows each one as it arrives. */
  async function readTurns(mine: number, before: Turns, queue: Mine[]) {
    const now = queue.slice(0, AT_ONCE), missed: Mine[] = [];
    let rest = queue.slice(AT_ONCE), t: Turns = { ...before, left: rest.length, missed: 0, reading: true };
    const show = () => { if (ticket.current === mine) setState({ status: "turns", turns: t, rest }); };
    show();
    await Promise.all(now.map((p) => turnOf(p, (path) => githubApi(path)).then((row) => { t = { ...t, read: inOrder([...t.read, row]) }; }, () => { missed.push(p); t = { ...t, missed: missed.length }; }).then(show)));
    // The ones GitHub refused stay first in line for the next try.
    rest = [...missed, ...rest]; t = { ...t, left: rest.length, reading: false }; show();
  }
  async function look(ask: string, push = true) {
    const pr = pullFrom(ask), pushed = pr ? null : pushedFrom(ask), person = pr || pushed ? null : personFrom(ask), project = pr || pushed ? null : projectFrom(ask), mine = ++ticket.current, done = (s: State) => { if (ticket.current === mine) setState(s); };
    if (person) {
      if (push) try { window.history.pushState(window.history.state, "", `/review?by=${person}`); } catch { /* it still runs without its own link */ }
      setState({ status: "reading", what: `what ${person} has open`, all: true });
      try {
        const { total, all } = await openBy(person, (path) => githubApi(path));
        if (ticket.current === mine) await readTurns(mine, { person: all[0]?.author ?? person, total, read: [], left: 0, missed: 0, piles: piles(all), reading: true }, all);
      } catch (e) { done({ status: "failed", message: e instanceof GithubApiError && e.status === 422 ? `GitHub has no public account called ${person}.` : (e instanceof GithubApiError && WHY[e.status]) || "Couldn't reach GitHub. Are you online?" }); }
      return;
    }
    if (project) {
      if (push) try { window.history.pushState(window.history.state, "", `/review?project=${project}`); } catch { /* it still runs without its own link */ }
      setState({ status: "reading", what: `every open pull request in ${project}`, queue: 0 });
      out.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
      try { const queue = await readQueue(project, (path) => githubApi(path), (total, titles) => done({ status: "reading", what: project, queue: total, files: titles })); if (ticket.current === mine) happen("pull"); done({ status: "queue", queue }); }
      catch (e) { done({ status: "failed", message: e instanceof GithubApiError && e.status === 422 ? `GitHub has nothing public called ${project}.` : e instanceof GithubApiError && (e.status === 403 || e.status === 429) ? "GitHub allows ten searches a minute from one address, and one queue takes most of them. Try again in a minute." : (e instanceof GithubApiError && WHY[e.status]) || "Couldn't reach GitHub. Are you online?" }); }
      return;
    }
    if (!pr && !pushed) return done({ status: "failed", message: "Paste a pull request's link, the link git push printed, a project, or a GitHub username." });
    const what = pr ? `${pr.repo} #${pr.number}` : pushed!.branch, asked = pr ? `${pr.repo}/pull/${pr.number}` : ask.trim();
    if (push) try { window.history.pushState(window.history.state, "", `/review?pr=${pr ? asked : encodeURIComponent(asked)}`); } catch { /* it still runs without its own link */ }
    setState({ status: "reading", what });
    if (window.innerWidth < 1000) out.current?.scrollIntoView({ block: "start", behavior: "smooth" });
    try { const api = <T,>(p: string) => githubApi<T>(p), read = await review(pr ? readPull(pr.repo, pr.number, api) : readPushed(pushed!, api), (p) => done({ status: "reading", what, title: p.title, files: p.touched })); if (ticket.current === mine) happen("pull"); done({ status: "done", ...read }); }
    catch (e) { done({ status: "failed", message: e instanceof NothingNew ? "That branch has nothing the project doesn't have yet. Commit, push, and try again." : (e instanceof GithubApiError && WHY[e.status]) || "Couldn't reach GitHub. Are you online?" }); }
  }
  useEffect(() => {
    const read = () => { const at = new URL(window.location.href).searchParams, asked = (at.get("pr") ?? at.get("project") ?? at.get("by"))?.slice(0, 300); if (asked) { setText(asked); void look(asked, false); } else { ticket.current++; setState({ status: "example" }); } };
    if (/[?&](?:pr|by|project)=/.test(window.location.search)) read();
    window.addEventListener("popstate", read); return () => window.removeEventListener("popstate", read);
  }, []);
  const submit = (e: FormEvent) => { e.preventDefault(); void look(text); };
  return (
    <div className="pg">
      <Branch tale="review" />
      <SiteBar at="review" action={<a className="bar-go" href="#maintainers">For maintainers</a>} />
      <main className="pg-in">
        <header className="rv-head">
          <h1>{state.status === "queue" || (state.status === "reading" && state.queue !== undefined) ? <>Which ones<br />need you?</> : state.status === "turns" || (state.status === "reading" && state.all) ? <>Whose turn<br />is it now?</> : <>What did this<br />pull request miss?</>}</h1>
          <form onSubmit={submit}>
            <label htmlFor="pr">Paste its link, or the one <code>git push</code> prints before you open it. Or type your username to see whose turn it is, or a project to sort its whole queue.</label>
            <div><input id="pr" value={text} onChange={(e) => setText(e.target.value)} required placeholder="A pull request, a project or a username" autoComplete="off" spellCheck={false} /><button type="submit" className="pg-go" disabled={state.status === "reading"}>{state.status === "reading" ? "Checking…" : "Check it"}</button></div>
          </form>
        </header>
        <div ref={out} className="rv-out" aria-live="polite" aria-busy={state.status === "reading"}>
          {state.status === "failed" && <p role="alert" className="find-bad">{state.message}</p>}
          {state.status === "reading" ? <div data-stage className="rv rv-wait">{state.queue !== undefined ? (state.files ? <ReadingFiles title={`${state.queue.toLocaleString("en-US")} open in ${state.what}`} say="Now who approved what, which checks fail, and who had the last word." files={state.files} /> : <p>Reading {state.what}.</p>) : state.files ? <ReadingFiles title={state.title!} say={`${state.files.length} changed ${state.files.length === 1 ? "file" : "files"} read. Now every file around ${state.files.length === 1 ? "it" : "them"}, for anything that still uses the old code.`} files={state.files} /> : <p>{state.all ? `Reading ${state.what}.` : `Reading ${state.what}, then every file around it. A big repo takes about ten seconds.`}</p>}</div>
            : state.status === "queue" ? <QueueList q={state.queue} />
            : state.status === "turns" ? <TurnsList t={state.turns} more={() => void readTurns(ticket.current, state.turns, state.rest)} />
            : <Result key={state.status} r={state.status === "done" ? state.review : REVIEW_EXAMPLE} why={state.status === "done" ? state.why : undefined} example={state.status !== "done"} />}
        </div>
        <section className="mt" id="maintainers" aria-labelledby="mt-h">
          <header><h2 id="mt-h">Look after a project?</h2><p>Fewer pull requests you have to explain, and the good ones easier to spot. Nothing here comments on, labels or closes anything. Mentoring someone? Ask for <a href="/trail#mentors">how they got there</a>.</p></header>
          <form className="mt-q" onSubmit={(e) => { e.preventDefault(); const p = projectFrom(String(new FormData(e.currentTarget).get("project") ?? "")); if (p) { setText(p); void look(p); window.scrollTo({ top: 0, behavior: "smooth" }); } }}>
            <label htmlFor="proj"><b>Sort your queue</b>Every open pull request, split by what you have to decide: approved and waiting, two people on one issue, already solved, answered, or never replied to. No login.</label>
            <div><input id="proj" name="project" required placeholder="owner/name" autoComplete="off" spellCheck={false} /><button type="submit" className="pg-go">Sort it</button></div>
          </form>
          <div>
            <Snippet title="Put this in CONTRIBUTING.md" text={RULES}>Newcomers and coding agents both read it before they start. IntelliRAG quotes it to anyone who looks for an issue in your project, before the list.</Snippet>
            <Snippet title="Run this on each pull request" text={PROVE}>It says if the issue was tried before, whether the new tests fail without the fix, and which file to read first. <a href={`${REPO}/tree/main/integrations/prove#readme`}>How it works</a></Snippet>
          </div>
        </section>
        <section className="how" aria-labelledby="how-h">
          <h2 id="how-h">What it won't do</h2>
          <div>
            <p><b>Write your answers.</b> It checks that they name the code you changed and say what you ran. A guess that does both gets through, so the review still counts.</p>
            <p><b>Whether AI wrote it.</b> We measured 2,069 pull requests. Long text, emoji and em dashes turn up in good work about as often. <a href={`${REPO}/tree/main/eval/slop#readme`}>The numbers</a></p>
            <p><b>Anything about the author.</b> Not their account, their history or their country. A newcomer gets the same four checks as you.</p>
            <p><b>That it's good.</b> It finds what a diff can't show. Whether the idea is right is still yours to judge. <a href={`${REPO}/tree/main/eval/pull-review#readme`}>How often it's wrong</a></p>
          </div>
        </section>
      </main>
      <SiteFoot />
    </div>
  );
}

const RULES = `Before you open a pull request:
1. Search closed pull requests for the issue number too.
   If someone tried before, say what's different this time.
2. Say how you hit the problem and why it happens,
   in your own words.
3. For a bug fix, add a test that fails without the fix.
One open pull request at a time until your first is merged.`;
const PROVE = `on: pull_request
permissions: { contents: read, issues: read, pull-requests: read }
jobs:
  prove:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
        with: { fetch-depth: 0, ref: '\${{ github.event.pull_request.head.sha }}', persist-credentials: false }
      - run: pip install -e . pytest
      - uses: charan-rathore/IntelliRAG/integrations/prove@main
        with: { run: 'pytest {tests}' }`;
function Snippet({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => { try { await navigator.clipboard.writeText(text); setCopied(true); window.setTimeout(() => setCopied(false), 1600); } catch { setCopied(false); } };
  return <div className="mt-one"><div className="mac"><div className="mac-bar"><span>{title}</span><button type="button" onClick={() => void copy()}>{copied ? "Copied" : "Copy"}</button></div><pre tabIndex={0}>{text}</pre></div><p>{children}</p></div>;
}

const KINDS: Array<[Kind, string]> = [["code", "code"], ["tests", "tests"], ["docs", "docs"], ["made", "written by a tool"]];
const said = { open: "still open", closed: "closed, not merged", merged: "merged" };
function Result({ r, why, example }: { r: Review; why?: string; example: boolean }) {
  const [copied, setCopied] = useState(false), ask = questions(r), all = KINDS.reduce((n, [k]) => n + r.lines[k], 0) || 1, blob = `https://github.com/${r.from ?? r.repo}/blob/${r.head}`;
  const copy = async () => { try { await navigator.clipboard.writeText(ask.map((q) => `- ${q}`).join("\n")); setCopied(true); window.setTimeout(() => setCopied(false), 1600); } catch { setCopied(false); } };
  const at = (p: Place) => <a href={`${blob}/${p.path}#L${p.line}`} target="_blank" rel="noreferrer">{p.path}:{p.line}</a>;
  const reads = r.touched.some((p) => familyOf(p)), unread = "Not checked, because the rest of the repo wasn't read.", none = "It reads Python, JavaScript, TypeScript, Go and Rust, and this changes none of them.";
  const tried = r.earlier?.length ?? 0, untested = r.lines.tests === 0 && r.lines.code > 0 ? r.touched.find((p) => familyOf(p) && kindOf(p) === "code") : undefined;
  return (
    <article data-stage className="rv" aria-label={r.number ? `Pull request ${r.number} in ${r.repo}, checked` : `Your branch for ${r.repo}, checked`}>
      <header>
        <p>{example ? "One of our own, and it caught us" : r.repo}<span>{r.state}</span></p>
        <h2><a href={r.url} target="_blank" rel="noreferrer">{r.title}{r.number > 0 && <> <em>#{r.number}</em></>}</a></h2>
        <div className="rv-read">
          <strong>{r.lines.code.toLocaleString("en-US")} of {all.toLocaleString("en-US")} lines are code to read</strong>
          <div aria-hidden="true">{KINDS.map(([k]) => r.lines[k] > 0 && <i key={k} data-k={k} style={{ flexGrow: Math.max(r.lines[k] / all, 0.015) }} />)}</div>
          <ul>{KINDS.map(([k, label]) => r.lines[k] > 0 && <li key={k}><i data-k={k} />{r.lines[k].toLocaleString("en-US")} {label}</li>)}</ul>
        </div>
      </header>
      <div className="rv-body" data-alone={!r.around || undefined}>
        {r.around ? <ReviewMap map={r.around.map} /> : <p className="rv-none">{why ?? "The rest of the repo couldn't be read."} Two of the four checks need it. On your own copy, <a href={`${REPO}#use-it-from-your-coding-agent`}><code>check_changes</code></a> has no size limit.</p>}
        <dl>
          <Row q="Has somebody tried this before?" hit={tried > 0}>
            {r.earlier === null ? "GitHub wouldn't search just now, so this is unknown." : tried ? <>{tried === 1 ? "Once." : `${tried} times.`} <ul>{r.earlier.slice(0, 5).map((e) => <li key={e.number}><a href={e.url} target="_blank" rel="noreferrer">#{e.number}</a> for #{e.issue}, {said[e.state]}</li>)}</ul></> : r.issues.length ? `Nobody else, for ${r.issues.map((i) => `#${i}`).join(" and ")}.` : "It names no issue it closes, so there's nothing to look up."}
          </Row>
          <Row q="Does anything still use the old code?" hit={Boolean(r.around?.left.length)}>
            {!reads ? none : !r.around ? unread : r.around.left.length ? <ul>{r.around.left.slice(0, 4).map((l) => <li key={l.name}><code>{l.name}()</code> {l.how === "gone" ? "is gone" : "takes something new"}, and {l.count === 1 ? "one place still calls it" : `${l.count} places still call it`}:{l.places.slice(0, 3).map((p) => <Fragment key={`${p.path}${p.line}`}><br />{at(p)}</Fragment>)}</li>)}</ul> : "Nothing outside it calls a function it took away or changed."}
          </Row>
          <Row q="Was some of it already written?" hit={Boolean(r.around?.twins.length)}>
            {!reads ? none : !r.around ? unread : r.around.twins.length ? <ul>{r.around.twins.slice(0, 4).map((t) => <li key={t.name}>It adds <code>{t.name}()</code>. The repo has one:<br />{at(t.place)}</li>)}</ul> : "No function it adds shares a name with one the repo has."}
          </Row>
          <Row q="Where do I start reading?" go>
            {r.first.length ? <ol>{r.first.slice(0, 3).map((f) => <li key={f.path}><a href={`${blob}/${f.path}`} target="_blank" rel="noreferrer">{f.path}</a><br />{f.fixes} {f.fixes === 1 ? "fix" : "fixes"} in {f.changes === 100 ? "its last 100" : f.changes} changes</li>)}</ol> : "Too few files, or too few past fixes, for the order to matter."}
          </Row>
        </dl>
      </div>
      {untested && <div className="rv-past"><p>{r.number ? "It changes" : "You changed"} <code>{untested}</code> and no test.</p><PastFixes repo={r.repo} branch="HEAD" path={untested} ask="See what past changes to it did" /></div>}
      <footer>
        {ask.length ? <><div><h3>{r.number ? "Ask the author" : "They would ask you"}</h3><ul>{ask.map((q) => <li key={q}>{q.split(/`([^`]+)`/).map((t, i) => (i % 2 ? <code key={i}>{t}</code> : t))}</li>)}</ul></div>{r.number > 0 && <button type="button" className="pg-go" onClick={() => void copy()}>{copied ? "Copied" : "Copy as a comment"}</button>}</>
          : <p>{r.around || !reads ? "Nothing to ask from these checks. Read it for what it does." : "Nothing to ask from the checks that ran."}</p>}
        {r.unread > 0 && <small>GitHub didn't show the changes in {r.unread} {r.unread === 1 ? "file" : "files"}, so {r.unread === 1 ? "it wasn't" : "they weren't"} checked.</small>}
      </footer>
      {(example || r.state === "open" || !r.number) && <SayFirst r={r} />}
      {!example && <TellUs repo={r.repo} said={ask.length ? `It would ask: ${ask.join(" ")}` : "It had nothing to ask."} />}
    </article>
  );
}
function Row({ q, hit, go, children }: { q: string; hit?: boolean; go?: boolean; children: ReactNode }) {
  return <div data-hit={hit || undefined} data-go={go || undefined}><dt>{q}</dt><dd>{children}</dd></div>;
}
