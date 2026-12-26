import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { STAGES, useKept } from "@/components/kept-issues";
import { Cells } from "@/components/landing/squares/cells";
import { free, LOOKED, TAKEN } from "@/components/landing/squares/scenes";
import { SiteBar } from "@/components/site-bar";
import { SiteFoot } from "@/components/site-foot";
import { repoFrom } from "@/lib/landing-repo";
import { page, sharedIssues } from "@/lib/seo";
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
function brief(r: ScoutResult, p: Pick): string {
  return [
    `# ${r.repo} #${p.number}: ${p.title}`, p.url, "",
    p.leads.length ? `## Files to read first\n${p.leads.map((l) => `- ${l.path} (${l.why})`).join("\n")}\n` : "",
    `## Plan\n${p.guide.map((g, i) => `${i + 1}. ${g.title} [${FROM[g.evidence]}]\n   ${g.detail.replace(/\n/g, "\n   ")}`).join("\n")}\n`,
    p.missing.length ? `## Not in the report, so ask or find out\n${p.missing.map((m) => `- ${m}`).join("\n")}\n` : "",
    r.testCommand ? `## Tests\n\`${r.testCommand}\`\n` : "",
    "## Rules\n- If the code changes, write a test that fails before you change it.\n- Make the smallest change that passes it.\n- The files above are leads, not facts: check them.\n- Follow the project's contributing guide and its rules on AI help.",
  ].filter(Boolean).join("\n");
}

function Issues() {
  const [repo, setRepo] = useState(""), [user, setUser] = useState(""), [first, setFirst] = useState(true), [language, setLanguage] = useState("All");
  const [state, setState] = useState<State>({ status: "idle" });
  const board = useKept(), ticket = useRef(0), answer = useRef<HTMLDivElement>(null);

  // /issues?repo=owner/name (the landing's box, and "Check again") runs that search on arrival.
  const arrived = useRef(false);
  useEffect(() => {
    if (arrived.current) return;
    arrived.current = true;
    const asked = new URL(window.location.href).searchParams.get("repo")?.trim().slice(0, 200);
    if (asked) void look(asked, "", true);
  }, []);

  async function look(ask = repo, who = user, beginner = first) {
    const mine = ++ticket.current, text = ask.trim(), done = (s: State) => { if (ticket.current === mine) setState(s); };
    if (!text) return;
    setRepo(text); setState({ status: "loading", what: repoFrom(text) ?? text });
    if (window.innerWidth < 1000) answer.current?.scrollIntoView({ block: "start", behavior: "smooth" });
    try {
      if (!repoFrom(text)) {
        const { projectsNamed } = await import("@/lib/rag/issue-scout.browser"), found = await projectsNamed(text);
        return done(found.length ? { status: "names", asked: text, found } : { status: "error", message: "Give the project as owner/name, or paste its GitHub link." });
      }
      const params = new URLSearchParams({ repo: text, limit: "6" });
      if (who.trim()) params.set("user", who.trim());
      if (beginner) params.set("first", "1");
      const res = await fetch(`/api/issues?${params}`, { signal: AbortSignal.timeout(45_000) }).catch((e: unknown) => { throw new Error(e instanceof Error && e.name === "TimeoutError" ? "GitHub is slow to answer right now. Try again in a minute." : "Couldn't reach IntelliRAG. Are you online?"); });
      const body = (await res.json().catch(() => ({ error: "That took too long. Try again in a minute." }))) as ScoutResult & { error?: string; code?: string };
      if (res.ok) return done({ status: "done", result: body });
      if (body.code !== "rate_limited") throw new Error(body.error ?? "Something went wrong.");
      const { scoutHere } = await import("@/lib/rag/issue-scout.browser");
      done({ status: "done", result: await scoutHere({ repo: text, user: who.trim() || undefined, first: beginner, limit: 6 }) });
    } catch (e) { done({ status: "error", message: e instanceof Error ? e.message : "Something went wrong." }); }
  }
  const submit = (e: FormEvent) => { e.preventDefault(); void look(); };

  return (
    <div className="pg">
      <SiteBar at="issues" action={<a className="bar-go" href="/first-contribution">New to this?</a>} />
      <main className="pg-in">
        <header className="pg-head">
          <div>
            <h1>Find an issue that's<br />really free to fix.</h1>
            <p>Name a project. You get issues nobody is working on, the files to open, and the steps to a pull request.</p>
          </div>
          <Cells scene={free} still={7} className="pg-count" label={`On 16 popular projects, ${LOOKED} issues looked free and ${TAKEN} of them already had a fix waiting.`} />
        </header>

        <div className="find">
            <form onSubmit={submit} className="find-form">
              <div className="find-fields">
                <label>Project or issue<input value={repo} onChange={(e) => setRepo(e.target.value)} required placeholder="owner/name, a link, or react" autoComplete="off" spellCheck={false} /></label>
                <label><span>Your GitHub username <em>optional, ranks by what you know</em></span><input value={user} onChange={(e) => setUser(e.target.value)} placeholder="octocat" autoComplete="off" spellCheck={false} /></label>
                <button type="submit" className="pg-go" disabled={state.status === "loading"}>{state.status === "loading" ? "Reading issues…" : "Find my issue"}</button>
                <label className="find-check"><input type="checkbox" checked={first} onChange={(e) => setFirst(e.target.checked)} />I'm new, show beginner issues first</label>
              </div>
            </form>
            {board.kept.length > 0 && (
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
            {state.status === "loading" ? <Reading what={state.what} /> : null}
            {state.status === "error" ? <p role="alert" className="find-bad">{state.message}{repoFrom(repo) && <> You can also <a href={`https://github.com/${repoFrom(repo)}/issues?${new URLSearchParams({ q: "is:issue is:open no:assignee -linked:pr sort:created-desc" })}`} target="_blank" rel="noreferrer">see its unclaimed issues on GitHub</a>. Read the last comments on each before you start.</>}</p> : null}
            {state.status === "names" ? <Names asked={state.asked} found={state.found} go={(r) => void look(r)} /> : null}
            {state.status === "done" ? <Found key={`${state.result.repo}${state.result.picks[0]?.number}`} result={state.result} kept={board} go={(r) => void look(r)} /> : null}
            {state.status === "idle" || state.status === "error" ? (
              <section className="start" aria-labelledby="start-h">
                <div className="start-top"><h2 id="start-h">Or start from one of these</h2><div role="group" aria-label="Language">{LANGUAGES.map((l) => <button key={l} type="button" aria-pressed={l === language} onClick={() => setLanguage(l)}>{l}</button>)}</div></div>
                <ul>{START.filter(([, l]) => language === "All" || l === language).map(([name, l, about]) => <li key={name}><button type="button" onClick={() => void look(name)}><i className="gh" aria-hidden="true" /><b>{name.split("/")[1]}</b><span>{about}</span><em>{l}</em></button></li>)}</ul>
              </section>
            ) : null}
          </div>
        </div>

        <section className="how" aria-labelledby="how-h">
          <h2 id="how-h">How it decides</h2>
          <div>
            <p><b>Free means free.</b> An issue drops out if a pull request for it is open, someone is assigned, someone claimed it in the comments, or a maintainer says the fix has already shipped.</p>
            <p><b>Good means doable.</b> Bugs you can reproduce from the report, recent ones, and ones close to your past work come first. The method follows PFIRec (ASE 2023).</p>
            <p><b>Files are leads.</b> On 170 real bugs the right file came first for 40% and in the top five for 56%. Read before you trust.</p>
          </div>
        </section>
      </main>
      <SiteFoot />
    </div>
  );
}

function Reading({ what }: { what: string }) {
  return <div className="reading"><p>Reading {what}</p><div aria-hidden="true">{Array.from({ length: 168 }, (_, i) => <i key={i} style={{ animationDelay: `${((i % 28) + Math.floor(i / 28) * 1.7) * 55}ms` }} />)}</div><span>Open issues, open pull requests, then the code. Usually under ten seconds.</span></div>;
}

function Names({ asked, found, go }: { asked: string; found: Array<{ repo: string; about: string; stars: number }>; go: (r: string) => void }) {
  return <section className="names"><h2>Which {asked}?</h2><ul>{found.map((f) => <li key={f.repo}><button type="button" onClick={() => go(f.repo)}><b>{f.repo}</b><span>{f.about}</span><em>{f.stars.toLocaleString("en-US")} stars</em></button></li>)}</ul></section>;
}

/** `names` in backticks, set as code. */
const ticks = (text: string) => text.split(/`([^`\n]+)`/).map((t, i) => (i % 2 ? <code key={i}>{t}</code> : t));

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

function Found({ result, kept, go }: { result: ScoutResult; kept: ReturnType<typeof useKept>; go: (r: string) => void }) {
  const [at, setAt] = useState(0), [copied, setCopied] = useState(false);
  const pick = result.picks[at], plan = useRef<HTMLDivElement>(null);
  const copy = async (text: string) => { try { await navigator.clipboard.writeText(text); setCopied(true); window.setTimeout(() => setCopied(false), 1600); } catch { setCopied(false); } };
  return (
    <section className="found" aria-label={`Issues in ${result.repo}`}>
      <p className="found-sum">Read <b>{result.considered}</b> open issues in <b>{result.repo}</b>{result.profile ? <> for <b>{result.profile.login}</b></> : null}.{result.alreadyBeingFixed ? <> Left out <b>{result.alreadyBeingFixed}</b> that already {result.alreadyBeingFixed === 1 ? "has" : "have"} a pull request.</> : null}</p>
      {result.notes.map((n) => <p key={n} className="found-note">{n}</p>)}
      {pick && !result.picks.some((p) => p.pickable) && <NoneFree result={result} go={go} />}
      {!pick ? <p className="find-bad">Nothing open to rank here. Try a related project, or ask its maintainers where they need help.</p> : (
        <div className="mac found-win">
          <div className="mac-bar"><i aria-hidden="true"><b /><b /><b /></i><span>{result.repo} / issues</span></div>
          <div className="found-two" data-one={result.picks.length === 1 || undefined}>
            {result.picks.length > 1 && <ol>{result.picks.map((p, i) => (
              <li key={p.number}><button type="button" aria-current={i === at || undefined} onClick={() => { setAt(i); if (window.innerWidth < 1000) plan.current?.scrollIntoView({ block: "start", behavior: "smooth" }); }}>
                <svg viewBox="0 0 16 16" aria-hidden="true" data-free={p.pickable || undefined}><path d="M8 9.500a1.500 1.500 0 1 0 0-3 1.500 1.500 0 0 0 0 3" /><path d="M8 0a8 8 0 1 1 0 16A8 8 0 0 1 8 0M1.500 8a6.500 6.500 0 1 0 13 0 6.500 6.500 0 0 0-13 0" /></svg>
                <span><b>{p.title}</b><em>#{p.number}{p.pickable ? "" : ", not free right now"}{p.labels.length ? `, ${p.labels.slice(0, 2).join(", ")}` : ""}</em></span>
              </button></li>))}</ol>}
            <div className="plan" ref={plan} key={pick.number}>
              <h2><a href={pick.url} target="_blank" rel="noreferrer">{pick.title} <span>#{pick.number}</span></a></h2>
              <div className="plan-do">
                {kept.has({ repo: result.repo, number: pick.number }) ? <span className="plan-kept">On your list</span> : <button type="button" className={pick.pickable ? "pg-go" : "pg-line"} onClick={() => kept.keep({ repo: result.repo, number: pick.number, title: pick.title })}>{pick.pickable ? "I'll take this one" : "Keep an eye on it"}</button>}
                <button type="button" className="pg-line" onClick={() => void copy(brief(result, pick))}>{copied ? "Copied" : "Copy brief for my agent"}</button>
              </div>
              <ul className="plan-why">{pick.reasons.map((r) => <li key={r.text} data-no={r.sign === "-" || undefined}>{r.text}</li>)}</ul>
              {pick.leads.length > 0 && <><h3>Open these first</h3><ul className="plan-files">{pick.leads.map((l) => <li key={l.path}><a href={`https://github.com/${result.repo}/blob/${result.defaultBranch}/${l.path}`} target="_blank" rel="noreferrer">{l.path}</a><span>{ticks(l.why)}</span></li>)}</ul></>}
              <h3>Then</h3>
              <ol className="plan-steps">{pick.guide.filter((g) => !pick.leads.length || !LISTED.has(g.title)).map((g) => <li key={g.title}><b>{g.title}</b><em data-gap={g.evidence === "missing" || undefined}>{FROM[g.evidence]}</em><p>{ticks(g.detail)}</p></li>)}</ol>
              {result.testCommand && pick.guide.some((g) => /tests running/.test(g.title)) && <p className="plan-test">Run the tests with <code>{result.testCommand}</code></p>}
              {pick.seenElsewhere.length > 0 && <><h3>The same error elsewhere on the web</h3><ul className="plan-files">{pick.seenElsewhere.map((h) => <li key={h.url}><a href={h.url} target="_blank" rel="noreferrer nofollow">{h.title}</a></li>)}</ul></>}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
