import { CLAIM_DAYS } from "@/lib/rag/issue-claims";
import { Names } from "@/components/names";
import { LikeThis } from "@/components/like-this";
import { ElsewhereToo } from "@/components/elsewhere";
import { PastFixes } from "@/components/past-fixes";
import { withLeads, type Alike, type LikeThis as PastFix } from "@/lib/like-this";
import { withTest } from "@/lib/past-fixes";
import { Held } from "@/components/held";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { nextFor } from "@/components/going";
import { JevKey } from "@/components/jev-key";
import { STAGES, useKept } from "@/components/kept-issues";
import { Cells } from "@/components/landing/squares/cells";
import { free, LOOKED, TAKEN } from "@/components/landing/squares/scenes";
import { Branch, happen } from "@/components/landing/squares/branch";
import { ReadingIssues, Treatment } from "@/components/reading";
import { TellUs } from "@/components/tell-us";
import { SiteBar } from "@/components/site-bar";
import { SiteFoot } from "@/components/site-foot";
import { repoFrom } from "@/lib/landing-repo";
import { scout } from "@/lib/scout-client";
import { page, sharedIssues } from "@/lib/seo";
import { fitSays } from "@/lib/rag/jev-fit";
import { freeOf } from "@/lib/rag/issue-worth";
import { answerOf } from "@/lib/rag/welcome";
import type { MapIssue } from "@/lib/rag/issue-map";
import type { ScoutResult } from "@/lib/rag/issue-scout-run";

type Pick = ScoutResult["picks"][number];
type State = { status: "idle" } | { status: "loading"; what: string } | { status: "error"; message: string } | { status: "names"; asked: string; found: Array<{ repo: string; about: string; stars: number }> } | { status: "done"; result: ScoutResult };

export const Route = createFileRoute("/issues")({
  head: ({ match }) => page({
    shared: sharedIssues(match.search),
    path: "/issues",
    title: "Find a good first issue that's really free to fix | IntelliRAG",
    description: "Name a GitHub project and get beginner-friendly open source issues nobody is fixing yet, the files to open, and the steps to your first pull request. Free, no sign-in.",
  }),
  component: Issues,
});

/** Active projects that take issues on GitHub, to start from. */
const START = [
  ["pytest-dev/pytest", "Python", "Testing"], ["scikit-learn/scikit-learn", "Python", "Machine learning"], ["pandas-dev/pandas", "Python", "Data tables"], ["zulip/zulip", "Python", "Team chat"],
  ["kivy/kivy", "Python", "Apps with touch"], ["processing/p5.js", "JavaScript", "Creative coding"], ["sveltejs/svelte", "JavaScript", "Web framework"], ["vitejs/vite", "TypeScript", "Build tool"],
  ["oppia/oppia", "TypeScript", "Free lessons"], ["kserve/kserve", "Go", "Serving AI models"], ["rust-lang/rust-clippy", "Rust", "Code checks"], ["checkstyle/checkstyle", "Java", "Code checks"],
] as const;
const LANGUAGES = ["All", ...new Set(START.map(([, l]) => l))];
/** Steps that only repeat the "Open these first" list; the copied brief keeps them. */
const LISTED = new Set(["Where to look", "Find the page"]);
const FROM: Record<Pick["guide"][number]["evidence"], string> = { issue: "from the issue", repo: "from the repo", missing: "not in the issue" };

/** Everything a coding agent (or you, next week) needs to pick this up cold. */
function brief(r: ScoutResult, p: Pick, past: PastFix[] = []): string {
  return [
    `# ${r.repo} #${p.number}: ${p.title}`, p.url, "",
    p.leads.length ? `## Files to read first\n${p.leads.map((l) => `- ${l.path} (${l.why})`).join("\n")}\n` : "",
    past.length ? `## Past changes that sound like it, to see how fixes look here\n${past.map((f) => `- ${f.title} (${f.files.join(", ")}) ${f.url}`).join("\n")}\n` : "",
    p.stop ? `## Where the error stops\nIn ${p.stop.name}, another project: ${p.stop.file}, line ${p.stop.line}.${p.stop.ours ? ` The last step in this one is ${p.stop.ours}.` : ""} Before you change anything here, find out whether the bug is there or in how it's called.\n` : "",
    `## Plan\n${p.guide.map((g, i) => `${i + 1}. ${g.title} [${FROM[g.evidence]}]\n   ${g.detail.replace(/\n/g, "\n   ")}`).join("\n")}\n`,
    p.missing.length ? `## Not in the report, so ask or find out\n${p.missing.map((m) => `- ${m}`).join("\n")}\n` : "",
    r.testCommand ? `## Tests\n\`${r.testCommand}\`\n` : "",
    "## Rules\n- Stop once you can reproduce it. Show me the failing test and ask me, in my own words, why it happens. If I can't say, explain it and ask again before you write a fix.\n- Don't open the pull request or post any comment. I do that, and I answer the review.\n- If the code changes, write a test that fails before you change it.\n- Make the smallest change that passes it.\n- Search closed pull requests for this issue. If somebody tried, say what is different this time.\n- The files above are leads, not facts: check them.\n- Follow the project's contributing guide and its rules on AI help.",
  ].filter(Boolean).join("\n");
}

function Issues() {
  const [repo, setRepo] = useState(""), [user, setUser] = useState(""), [likes, setLikes] = useState(""), [first, setFirst] = useState(true), [language, setLanguage] = useState("All");
  const [state, setState] = useState<State>({ status: "idle" });
  const board = useKept(), ticket = useRef(0), answer = useRef<HTMLDivElement>(null);

  // The address says what was searched, so a refresh, a shared link and Back all show the same thing.
  // /issues?repo=owner/name also comes from the landing's box.
  useEffect(() => {
    const read = () => {
      const p = new URL(window.location.href).searchParams, asked = p.get("repo")?.trim().slice(0, 200) ?? "", who = p.get("user")?.trim().slice(0, 60) ?? "", want = p.get("likes")?.trim().slice(0, 80) ?? "", beginner = p.get("new") !== "0";
      setUser(who); setLikes(want); setFirst(beginner);
      if (asked) return void look(asked, who, beginner, false, want);
      ticket.current += 1; setRepo(""); setState({ status: "idle" });
    };
    if (new URL(window.location.href).searchParams.has("repo")) read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, []);

  async function look(ask = repo, who = user, beginner = first, push = true, want = likes) {
    const text = ask.trim();
    if (!text) return;
    const mine = ++ticket.current, done = (s: State) => { if (ticket.current === mine) setState(s); };
    if (push) {
      const to = `/issues?${new URLSearchParams({ repo: text, ...(who.trim() ? { user: who.trim() } : {}), ...(want.trim() ? { likes: want.trim() } : {}), ...(beginner ? {} : { new: "0" }) })}`;
      try { if (to !== window.location.pathname + window.location.search) window.history.pushState(window.history.state, "", to); } catch { /* the search still runs without its own link */ }
    }
    setRepo(text); setState({ status: "loading", what: repoFrom(text) ?? text });
    if (window.innerWidth < 1000) answer.current?.scrollIntoView({ block: "start", behavior: "smooth" });
    try {
      if (!repoFrom(text)) {
        const { projectsNamed } = await import("@/lib/rag/issue-scout.browser"), found = await projectsNamed(text);
        return done(found.length ? { status: "names", asked: text, found } : { status: "error", message: "Give the project as owner/name, or paste its GitHub link." });
      }
      const result = await scout(text, who.trim(), beginner, 6, want.trim());
      if (ticket.current === mine) happen("pull");
      done({ status: "done", result });
    } catch (e) { if (ticket.current === mine) happen("error"); done({ status: "error", message: e instanceof Error ? e.message : "Something went wrong." }); }
  }
  const submit = (e: FormEvent) => { e.preventDefault(); void look(); };

  return (
    <div className="pg">
      <Branch tale="issues" />
      <SiteBar at="issues" action={<a className="bar-go" href="/first-contribution">New to this?</a>} />
      <main className="pg-in">
        {/* Once there's something to read, the page is the tool and the introduction gets out of its way. */}
        <header className={state.status === "idle" || state.status === "error" ? "pg-head" : "sr-only"}>
          <div>
            <h1>Find one issue.<br />Fix it well.</h1>
            <p>Name a project. You get issues nobody is working on, the files to open, and what a maintainer needs to see to say yes.</p>
          </div>
          <Cells scene={free} still={7} className="pg-count" label={`On 16 popular projects, ${LOOKED} issues looked free and ${TAKEN} of them already had a fix waiting.`} />
        </header>

        <div className="find">
            <form onSubmit={submit} data-stage className="find-form">
              <div className="find-one">
                <label htmlFor="find-repo">Which project?</label>
                <div><input id="find-repo" value={repo} onChange={(e) => setRepo(e.target.value)} required placeholder="react, owner/name, or an issue's link" autoComplete="off" spellCheck={false} /><button type="submit" className="pg-go" disabled={state.status === "loading"}>{state.status === "loading" ? "Reading issues…" : "Find my issue"}</button></div>
              </div>
              <details className="find-fit" open={Boolean(user || likes) || undefined}>
                <summary>Make it fit you <span>{[user && `ranked for ${user}`, likes && `likes ${likes}`, first ? "beginner issues first" : ""].filter(Boolean).join(", ") || "optional"}</span></summary>
                <div className="find-fields">
                  <label><span>Your GitHub username <em>to rank by what you know</em></span><input value={user} onChange={(e) => setUser(e.target.value)} placeholder="octocat" autoComplete="off" spellCheck={false} /></label>
                  <label><span>What you'd like to work on</span><input value={likes} onChange={(e) => setLikes(e.target.value)} placeholder="typing, windows, docs" autoComplete="off" maxLength={80} /></label>
                  <JevKey />
                  <label className="find-check"><input type="checkbox" checked={first} onChange={(e) => setFirst(e.target.checked)} />I'm new, show beginner issues first</label>
                </div>
              </details>
            </form>
            {board.kept.length > 0 && (state.status === "idle" || state.status === "error") && (
              <section className="kept" aria-labelledby="kept-h">
                <h2 id="kept-h">What you're working on</h2>
                <ul>{board.kept.map((k) => (
                  <li key={`${k.repo}#${k.number}`}>
                    <a href={`https://github.com/${k.repo}/issues/${k.number}`} target="_blank" rel="noreferrer">{k.title}</a>
                    <p>{k.repo} #{k.number}</p>
                    <div className="kept-row">
                      <div className="kept-steps" role="group" aria-label={`How far along: ${STAGES[k.stage]}`}>{STAGES.map((s, i) => <button key={s} type="button" title={s} aria-label={s} aria-pressed={i <= k.stage} onClick={() => board.move(k, i)} />)}</div>
                      <span>{STAGES[k.stage]}</span>
                      <button type="button" onClick={() => void look(`${k.repo}/issues/${k.number}`, "", first)}>Still free?</button>
                      <button type="button" aria-label={`Stop tracking #${k.number}`} onClick={() => board.drop(k)}>Remove</button>
                    </div>
                  </li>))}</ul>
              </section>
            )}

          <div ref={answer} className="find-main" aria-live="polite" aria-busy={state.status === "loading"}>
            {state.status === "loading" ? <ReadingIssues what={state.what} /> : null}
            {state.status === "error" ? <p role="alert" className="find-bad">{state.message}{repoFrom(repo) && !/doesn't exist/.test(state.message) && <> You can also <a href={`https://github.com/${repoFrom(repo)}/issues?${new URLSearchParams({ q: "is:issue is:open no:assignee -linked:pr sort:created-desc" })}`} target="_blank" rel="noreferrer">see its unclaimed issues on GitHub</a>. Read the last comments on each before you start.</>}</p> : null}
            {state.status === "names" ? <Names asked={state.asked} found={state.found} go={(r) => void look(r)} /> : null}
            {state.status === "done" ? <Found key={`${state.result.repo}${state.result.picks[0]?.number}`} result={state.result} kept={board} go={(r) => void look(r)} who={user.trim()} likes={likes.trim()} first={first} /> : null}
            {state.status === "idle" || state.status === "error" ? (
              <section className="start" aria-labelledby="start-h">
                <div className="start-top"><h2 id="start-h">Or start from one of these</h2><div role="group" aria-label="Language">{LANGUAGES.map((l) => <button key={l} type="button" aria-pressed={l === language} onClick={() => setLanguage(l)}>{l}</button>)}</div></div>
                <ul>{START.filter(([, l]) => language === "All" || l === language).map(([name, l, about]) => <li key={name}><button type="button" onClick={() => void look(name)}><i className="gh" aria-hidden="true" /><b>{name.split("/")[1]}</b><span>{about}</span><em>{l}</em></button></li>)}</ul>
                <Held of="li button" />
              </section>
            ) : null}
          </div>
        </div>

        <section className="how" aria-labelledby="how-h">
          <h2 id="how-h">How it decides</h2>
          <div>
            <p><b>Free means free.</b> An issue drops out if a pull request for it is open, someone is assigned, someone claimed it in the comments, or a maintainer says it's already fixed or no longer wanted. A claim counts until that person has been quiet for {CLAIM_DAYS} days. After that the issue comes back, with a note to ask first.</p>
            <p><b>Good means doable.</b> Bugs you can reproduce from the report, recent ones, and ones close to your past work come first. The method follows PFIRec (ASE 2023).</p>
            <p><b>Files are leads.</b> On 170 real bugs the right file came first for 40% and in the top five for 56%. Read before you trust.</p>
          </div>
        </section>
      </main>
      <SiteFoot />
    </div>
  );
}

/** `names` in backticks, set as code. */
const ticks = (text: string) => text.split(/`([^`\n]+)`/).map((t, i) => (i % 2 ? <code key={i}>{t}</code> : t));
/** The same, with addresses you can open. Some playgrounds put the whole program in theirs, so what's shown is cut. */
const linked = (text: string) => text.split(/(https?:\/\/[^\s”]+)/).map((t, i) => (i % 2 ? <a key={i} href={t} target="_blank" rel="noreferrer nofollow">{t.length > 70 ? `${t.slice(0, 69)}…` : t}</a> : <span key={i}>{ticks(t)}</span>));

/** A step's text, with any snippet in it set as a block you can copy. */
const steps = (text: string) => text.split(/^```\n([\s\S]*?)\n```$/m).map((t, i) => (i % 2 ? <pre key={i} tabIndex={0}>{t}</pre> : t.trim() ? <p key={i}>{linked(t.trim())}</p> : null));

/** No list to show. Says where the issues are, and what to do instead. */
function Elsewhere({ result, go }: { result: ScoutResult; go: (r: string) => void }) {
  const away = /doesn't take issues/.test(result.notes.join(" ")), gone = /archived/.test(result.notes.join(" ")), repo = `https://github.com/${result.repo}`;
  const others = START.filter(([name]) => name.toLowerCase() !== result.repo.toLowerCase()).slice(0, 4);
  return (
    <div className="found-none">
      <p><b>{gone ? "Nobody works on this project any more." : away ? `${result.repo.split("/")[1]} keeps its issues somewhere else.` : "Nothing open to work on here."}</b> {gone ? "" : away ? "We only read the ones on GitHub, so pick one there. You can still ask its docs how to send a change." : "Ask its maintainers where they need help, or try another project."}</p>
      <p className="found-go">{away && <a className="pg-go" href={result.tracker ?? `${repo}#readme`} target="_blank" rel="noreferrer">{result.tracker ? "Open its issue tracker" : "See where, in its README"}</a>}{!gone && <a className="pg-line" href={`/ask?${new URLSearchParams({ repo: result.repo, q: "How do I contribute?" })}`}>How do I contribute?</a>}</p>
      <p>Or find one in</p>
      <div>{others.map(([name]) => <button key={name} type="button" onClick={() => go(name)}>{name.split("/")[1]}</button>)}</div>
    </div>
  );
}

/** Said before the list, so nobody reads six plans to learn that none can be started. */
function NoneFree({ result, go }: { result: ScoutResult; go: (r: string) => void }) {
  const one = result.picks.length === 1, others = START.filter(([name]) => name.toLowerCase() !== result.repo.toLowerCase()).slice(0, 4);
  return (
    <div className="found-none">
      <p><b>{one ? "This issue isn't free right now." : `None of the ${result.picks.length} closest issues in ${result.repo} is free right now.`}</b> {one ? "The first line below says what is holding it up." : "Each one says what is holding it up. You can keep an eye on one, or try another project:"}</p>
      {!one && <div>{others.map(([name]) => <button key={name} type="button" onClick={() => go(name)}>{name.split("/")[1]}</button>)}</div>}
    </div>
  );
}

type Tab = "best" | "critical" | "bug" | "feature" | "docs" | "try" | "all";
const TABS: Array<[Tab, string, (i: MapIssue) => boolean]> = [
  ["best", "Best for you", () => false], ["critical", "Most critical", (i) => i.critical !== null], ["bug", "Bugs", (i) => i.kind === "bug"],
  ["feature", "Features", (i) => i.kind === "feature"], ["docs", "Docs", (i) => i.kind === "docs"],
  ["try", "Try and report", (i) => i.kind === "try"], ["all", "All open", () => true],
];
/** Rows shown before "Show more": enough to fill the window beside a plan. */
const ROWS = 12;
type Row = { number: number; title: string; free: boolean; under: string; why?: string; /** Why somebody wants it. */ good?: string };
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const said = (i: MapIssue) => [`#${i.number}`, i.held ? "not free right now" : null, i.reactions ? plural(i.reactions, "reaction") : null, i.comments ? plural(i.comments, "comment") : null].filter(Boolean).join(", ");

function Found({ result, kept, go, who, likes, first }: { result: ScoutResult; kept: ReturnType<typeof useKept>; go: (r: string) => void; who: string; likes: string; first: boolean }) {
  const [tab, setTab] = useState<Tab>("best"), [open, setOpen] = useState(result.picks[0]?.number ?? 0), [more, setMore] = useState(false);
  // Plans opened from the list, read when asked for. A string is why one couldn't be read.
  const [read, setRead] = useState<Record<number, Pick | string>>({});
  const plan = useRef<HTMLDivElement>(null), all = result.all ?? [];
  const pick = result.picks.find((p) => p.number === open) ?? read[open], from = all.find((i) => i.number === open);
  const tabs = TABS.map(([id, name, has]) => ({ id, name, n: id === "best" ? result.picks.length : all.filter(has).length, has })).filter((t) => t.n > 0);
  const now = tabs.find((t) => t.id === tab) ?? tabs[0];
  const rows: Row[] = tab === "best"
    ? result.picks.map((p) => ({ number: p.number, title: p.title, free: p.pickable, good: p.wanted ?? undefined, under: `#${p.number}${p.pickable ? "" : ", not free right now"}${p.labels.length ? `, ${p.labels.slice(0, 2).join(", ")}` : ""}` }))
    : all.filter(now?.has ?? (() => false)).map((i) => ({ number: i.number, title: i.title, free: !i.held, under: said(i), why: tab === "critical" ? i.critical?.short : undefined, good: tab === "critical" ? undefined : (i.wanted ?? undefined) }));

  // With nothing to list, the plan has the window to itself.
  const listed = result.picks.length > 1 || (result.picks.length > 0 && all.length > 0);
  const show = (n: number) => {
    setOpen(n);
    if (window.innerWidth < 1000) plan.current?.scrollIntoView({ block: "start", behavior: "smooth" });
    if (result.picks.some((p) => p.number === n) || (read[n] && typeof read[n] !== "string")) return;
    setRead((r) => { const { [n]: _, ...rest } = r; return rest; });
    scout(`${result.repo}/issues/${n}`, who, first, 6, likes)
      .then((r) => r.picks.find((p) => p.number === n) ?? "Its comments couldn't be read just now, so we can't say if it's free. Try again in a minute.", (e: unknown) => (e instanceof Error ? e.message : "Something went wrong."))
      .then((p) => setRead((r) => ({ ...r, [n]: p })));
  };

  const turnTo = (id: Tab) => {
    setTab(id); setMore(false);
    // Beside the list there's room for a plan, so it's never left on an issue from another list.
    const list = id === "best" ? result.picks : all.filter(TABS.find(([t]) => t === id)![2]);
    if (window.innerWidth >= 1000 && list[0] && !list.slice(0, ROWS).some((i) => i.number === open)) show(list[0].number);
  };

  return (
    <section className="found" aria-label={`Issues in ${result.repo}`}>
      <p className="found-sum" hidden={!result.considered}>Read <b>{result.considered}</b> open {result.considered === 1 ? "issue" : "issues"} in <b>{result.repo}</b>{result.profile ? <> for <b>{result.profile.login}</b></> : null}.{result.alreadyBeingFixed ? <> <b>{result.alreadyBeingFixed}</b> already {result.alreadyBeingFixed === 1 ? "has" : "have"} a pull request.</> : null}</p>
      {result.welcome && !listed && <p className="found-sum">{result.welcome.say}</p>}
      {Date.now() - Date.parse(result.readAt) > 15 * 60_000 && <p className="found-note">Read {Math.round((Date.now() - Date.parse(result.readAt)) / 60_000)} minutes ago. Look at the thread once more before you start.</p>}
      {result.notes.filter((n) => !/doesn't take issues/.test(n)).map((n) => <p key={n} className="found-note">{n}</p>)}
      {result.picks.length > 0 && !result.picks.some((p) => p.pickable) && <NoneFree result={result} go={go} />}
      {!result.picks.length ? <Elsewhere result={result} go={go} /> : (
        <div className="mac found-win">
          <div className="mac-bar"><i aria-hidden="true"><b /><b /><b /></i><span>{result.repo} / issues</span></div>
          {all.length > 0 && <div className="found-tabs" role="group" aria-label="Which issues to show">{tabs.map((t) => <button key={t.id} type="button" aria-pressed={t.id === tab} onClick={() => turnTo(t.id)}>{t.name}<span>{t.n}</span></button>)}</div>}
          <div className="found-two" data-one={!listed || undefined}>
            {listed && <div className="found-list">
              <ol>{rows.slice(0, more ? undefined : ROWS).map((r) => (
                <li key={r.number}><button type="button" aria-current={r.number === open || undefined} onClick={() => show(r.number)}>
                  <svg viewBox="0 0 16 16" aria-hidden="true" data-free={r.free || undefined}><path d="M8 9.500a1.500 1.500 0 1 0 0-3 1.500 1.500 0 0 0 0 3" /><path d="M8 0a8 8 0 1 1 0 16A8 8 0 0 1 8 0M1.500 8a6.500 6.500 0 1 0 13 0 6.500 6.500 0 0 0-13 0" /></svg>
                  <span><b>{ticks(r.title)}</b>{r.why ? <strong>{r.why}</strong> : r.good && <small>{r.good}</small>}<em>{r.under}</em></span>
                </button></li>))}</ol>
              {!more && rows.length > ROWS && <button type="button" className="found-more" onClick={() => setMore(true)}>Show {rows.length - ROWS} more</button>}
              <Treatment result={result} />
            </div>}
            <div className="plan" ref={plan} key={open} aria-live="polite">
              {typeof pick === "object" ? <Plan result={result} pick={pick} kept={kept} known={Boolean(who || likes)} /> : (
                <>
                  <h2><a href={from?.url} target="_blank" rel="noreferrer">{ticks(from?.title ?? "")} <span>#{open}</span></a></h2>
                  {from?.critical && <p className="plan-crit">{from.critical.because}</p>}
                  {typeof pick === "string"
                    ? <><p className="plan-wait" role="alert">{pick}</p><div className="plan-do"><button type="button" className="pg-line" onClick={() => show(open)}>Try again</button></div></>
                    : <><p className="plan-wait">Reading the comments and the code for this one…</p><div className="plan-bones" aria-hidden="true"><i /><i /><i /><i /><i /></div></>}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

const cap = (t: string) => t[0]!.toUpperCase() + t.slice(1);
/** The four things to know before you spend a weekend on it. Each answer has what it rests on under it. */
function Worth({ result, pick, known }: { result: ScoutResult; pick: Pick; known: boolean }) {
  const free = freeOf(pick), fit = pick.reasons.filter((r) => r.about === "fit"), w = result.welcome;
  const rows: Array<{ ask: string; answer: string; why: string[]; is: "yes" | "no" | "so" }> = [
    { ask: "Can I take it?", ...free, is: free.answer === "Yes" ? "yes" : pick.pickable ? "so" : "no" },
    { ask: "Does it matter?", answer: pick.wanted ? cap(pick.wanted) : "To one person so far", why: pick.matters, is: pick.wanted ? "yes" : "so" },
    { ask: "Will they merge it?", answer: answerOf(w), why: [w?.say ?? "We couldn't read how this project treats pull requests from outside."], is: w?.mood === "good" ? "yes" : w?.mood === "shut" ? "no" : "so" },
    { ask: "Does it suit me?", answer: fit.length ? (fit.some((r) => r.sign === "+") ? "Looks like it" : "It'd be new to you") : known ? "Nothing says so" : "We don't know you yet", why: fit.length ? fit.map((r) => r.text) : [known ? "It isn't close to what you've done or asked for. That can still be a good reason to pick it." : "Open “Make it fit you” above and add your GitHub name, or what you like. Then this fills in."], is: fit.some((r) => r.sign === "+") ? "yes" : "so" },
  ];
  if (pick.fit) { const said = fitSays(pick.fit), sure = Math.min(pick.fit.suits ?? 1, pick.fit.clear ?? 1); rows.push({ ask: "What does Jev think?", answer: sure >= 0.7 ? "Good one for you" : sure >= 0.4 ? "Could go either way" : "Probably not this one", why: [...said, "A guess. Read the issue before you trust it."], is: sure >= 0.7 ? "yes" : "so" }); }
  return <dl className="worth">{rows.map((r) => <div key={r.ask} data-is={r.is}><dt>{r.ask}</dt><dd><b>{r.answer}</b>{r.why.slice(0, 4).map((t) => <p key={t}>{linked(t)}</p>)}</dd></div>)}</dl>;
}

/** One issue, from "is it free" to the last step. */
function Plan({ result, pick: asRead, kept, known }: { result: ScoutResult; pick: Pick; kept: ReturnType<typeof useKept>; known: boolean }) {
  // Once the file's history names a test, the steps and the copied plan name that one too.
  const [test, setTest] = useState<{ of: string; path: string } | null>(null), of = `${result.repo}#${asRead.number}`;
  const [past, setPast] = useState<{ of: string; is: Alike } | null>(null), like = past?.of === of ? past.is : null;
  const pick = useMemo(() => { const led = like?.leads.length ? withLeads(asRead, like.leads) : asRead; return test?.of === of ? withTest(led, test.path) : led; }, [asRead, test, of, like]);
  const [copied, setCopied] = useState(false);
  // Two at a time. More than that and maintainers end up waiting on you.
  const mine = kept.has({ repo: result.repo, number: pick.number }), busy = kept.kept.filter((k) => k.stage < 3).length >= 2;
  const going = kept.kept.find((k) => k.repo === result.repo && k.number === pick.number && k.stage < STAGES.length - 1);
  const copy = async (text: string) => { try { await navigator.clipboard.writeText(text); setCopied(true); window.setTimeout(() => setCopied(false), 1600); } catch { setCopied(false); } };
  return (
    <>
      <h2><a href={pick.url} target="_blank" rel="noreferrer">{ticks(pick.title)} <span>#{pick.number}</span></a></h2>
      <div className="plan-do">
        {going ? <><a className="pg-go" href={nextFor(going).href}>{nextFor(going).go}</a><span className="plan-kept">Yours now. Next: {nextFor(going).say[0]!.toLowerCase() + nextFor(going).say.slice(1)}.</span></> : mine ? <span className="plan-kept">On your list</span> : busy && pick.pickable ? <a className="pg-line plan-busy" href="/issues#kept-h">You have two going. Finish one first</a> : <button type="button" className={pick.pickable ? "pg-go" : "pg-line"} onClick={() => kept.keep({ repo: result.repo, number: pick.number, title: pick.title })}>{pick.pickable ? "I'll take this one" : "Keep an eye on it"}</button>}
        <button type="button" className="pg-line" onClick={() => void copy(brief(result, pick, like?.fixes))}>{copied ? "Copied" : "Copy a plan to work through"}</button>
      </div>
      <Worth result={result} pick={pick} known={known} />
      <ElsewhereToo repo={result.repo} number={asRead.number} stop={asRead.stop ?? null} links={asRead.links ?? []} />
      <ul className="plan-why" aria-label="What the work is like">{pick.reasons.filter((r) => r.about === "work").map((r) => <li key={r.text} data-no={r.sign === "-" || undefined}>{r.text}</li>)}</ul>
      {pick.leads.length > 0 && <><h3>Open these first</h3><ul className="plan-files">{pick.leads.map((l) => <li key={l.path}><a href={`https://github.com/${result.repo}/blob/${result.defaultBranch}/${l.path}`} target="_blank" rel="noreferrer">{l.path}</a><span>{ticks(l.why)}</span></li>)}</ul>{/\.\w+$/.test(pick.leads[0]!.path) && <PastFixes repo={result.repo} branch={result.defaultBranch} path={pick.leads[0]!.path} named={pick.namedTest} ask="Which test goes with it?" found={(path) => setTest({ of, path })} />}</>}
      {!pick.guide.some((g) => g.title === "Find the page") && <LikeThis repo={result.repo} branch={result.defaultBranch} number={asRead.number} leads={asRead.leads} found={(is) => setPast({ of, is })} />}
      <h3>Then</h3>
      <ol className="plan-steps">{pick.guide.filter((g) => !pick.leads.length || !LISTED.has(g.title)).map((g) => <li key={g.title}><b>{g.title}</b><em data-gap={g.evidence === "missing" || undefined}>{FROM[g.evidence]}</em>{steps(g.detail)}</li>)}</ol>
      <p className="plan-test">First time? <a href={`/first-contribution?repo=${encodeURIComponent(result.repo)}`}>Every step from here to the pull request</a>, with the commands filled in for {result.repo.split("/")[1]}.</p>
      {result.testCommand && pick.guide.some((g) => /tests running/.test(g.title)) && <p className="plan-test">Run the tests with <code>{result.testCommand}</code></p>}
      {pick.seenElsewhere.length > 0 && <><h3>The same error elsewhere on the web</h3><ul className="plan-files">{pick.seenElsewhere.map((h) => <li key={h.url}><a href={h.url} target="_blank" rel="noreferrer nofollow">{h.title}</a></li>)}</ul></>}
      <TellUs className="plan-test" repo={result.repo} said={`Suggested #${pick.number}, "${pick.title}". ${pick.reasons.map((r) => r.text).join(" ")} Files: ${pick.leads.map((l) => l.path).join(", ") || "none"}. Tests: ${result.testCommand ?? "none"}.`} />
    </>
  );
}
