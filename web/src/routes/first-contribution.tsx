import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Cells } from "@/components/landing/squares/cells";
import { ship } from "@/components/landing/squares/scenes";
import { SiteBar } from "@/components/site-bar";
import { SiteFoot } from "@/components/site-foot";
import { repoFrom } from "@/lib/landing-repo";
import { page, SITE } from "@/lib/seo";

const TITLE = "How to make your first open source contribution (step by step)";
const ABOUT = "A practical guide to your first open source pull request: pick a project, find an issue nobody is fixing, set it up, write a failing test, open the PR and get it merged. With the exact git commands for your project.";
const UPDATED = "2026-12-23";

/** The questions people type into a search box, answered in the first sentence. */
const FAQ: Array<[string, string]> = [
  ["Do I need to be a good programmer to contribute to open source?", "No. You need to be able to read code patiently and follow instructions. Many first pull requests fix a confusing sentence in the docs, add a missing test, or correct an error message. Those get reviewed and merged like anything else."],
  ["How do I find a good first issue that isn't already taken?", "Search the issue number in the project's pull requests tab before you start. Labels like \"good first issue\" are often out of date: when we checked 72 issues that looked free across 16 popular projects, 30 already had an open pull request. The issue finder on this site does that check for you."],
  ["Do I have to ask before I start working on an issue?", "Read the project's CONTRIBUTING file first, because projects differ. Some assign issues, some ask you to comment, and many are happy for you to just open a pull request. If it isn't written down, one short comment saying what you plan to do is enough."],
  ["What if someone opens a pull request for my issue first?", "Look at theirs. If it's active, help it along: test it, or review it kindly. If it has been quiet for weeks, ask in the thread whether you can take over. Opening a second one without a word usually annoys everyone."],
  ["How long does it take for a pull request to be reviewed?", "Anything from an hour to a few weeks, since most maintainers are volunteers. If you've heard nothing after about a week, leave one polite comment. Projects that merged several outside pull requests this month will answer sooner than quiet ones."],
  ["Can I use AI to write my first contribution?", "Check the project's rules first: some welcome it, some want it disclosed, and some refuse it. Wherever it's allowed, you still have to understand every line, run the tests yourself and answer the review in your own words."],
  ["How do I get ready for Google Summer of Code 2027?", "Start contributing before applications open. Contributor applications run from 15 March to 30 March 2027, and accepted organisations are announced on 18 February. Two or three merged pull requests in a project, and maintainers who know your name, help more than a polished proposal alone."],
];

export const Route = createFileRoute("/first-contribution")({
  head: () => page({
    path: "/first-contribution", title: `${TITLE} | IntelliRAG`, description: ABOUT,
    data: [
      { "@type": "TechArticle", headline: TITLE, description: ABOUT, dateModified: UPDATED, datePublished: UPDATED, mainEntityOfPage: `${SITE}/first-contribution`, image: `${SITE}/og.jpg`, author: { "@type": "Person", name: "Charan Rathore", url: "https://github.com/charan-rathore" }, publisher: { "@type": "Organization", name: "IntelliRAG", url: SITE } },
      { "@type": "FAQPage", mainEntity: FAQ.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) },
      { "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "IntelliRAG", item: SITE }, { "@type": "ListItem", position: 2, name: "First pull request", item: `${SITE}/first-contribution` }] },
    ],
  }),
  component: Guide,
});

const DONE = "intellirag.first-pr";

function Term({ title, children }: { title: string; children: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => { try { await navigator.clipboard.writeText(children); setCopied(true); window.setTimeout(() => setCopied(false), 1400); } catch { setCopied(false); } };
  return <div className="mac term"><div className="mac-bar"><i aria-hidden="true"><b /><b /><b /></i><span>{title}</span><button type="button" onClick={() => void copy()}>{copied ? "Copied" : "Copy"}</button></div><pre><code>{children}</code></pre></div>;
}

function Guide() {
  const [repo, setRepo] = useState(""), [me, setMe] = useState(""), [done, setDone] = useState<number[]>([]);
  useEffect(() => {
    try { const d = JSON.parse(window.localStorage.getItem(DONE) ?? "[]") as unknown; if (Array.isArray(d)) setDone(d.filter((n): n is number => Number.isInteger(n))); } catch { /* start fresh */ }
    const asked = repoFrom(new URL(window.location.href).searchParams.get("repo") ?? ""); if (asked) setRepo(asked);
  }, []);
  const tick = (n: number) => setDone((all) => { const next = all.includes(n) ? all.filter((x) => x !== n) : [...all, n]; try { window.localStorage.setItem(DONE, JSON.stringify(next)); } catch { /* lasts as long as the page */ } return next; });
  const project = repoFrom(repo) ?? "OWNER/PROJECT", name = project.split("/")[1]!, you = /^[A-Za-z0-9-]{1,39}$/.test(me.trim()) ? me.trim() : "YOUR-USERNAME";

  const steps = useMemo((): Array<{ id: string; title: string; body: ReactNode }> => [
    { id: "pick-a-project", title: "Pick a project you already use", body: <>
      <p>You'll understand the bug faster if you've felt it. Look through what you installed this month: a library, an editor plugin, a command-line tool.</p>
      <p>Then check it's alive. Open its pull requests, choose <b>Closed</b>, and look for ones from strangers merged in the last few weeks. If there are none, your work will sit there too, so pick another.</p>
    </> },
    { id: "find-a-free-issue", title: "Find an issue nobody is fixing", body: <>
      <p>A "good first issue" label only says it was free once. Before you start, search the issue's number in the project's pull requests, and read the last few comments for "I'm working on this".</p>
      <p>Of 72 issues that looked free in 16 popular projects, 30 already had an open pull request. One had ten.</p>
      <p><a className="pg-go" href={repoFrom(repo) ? `/issues?repo=${encodeURIComponent(project)}` : "/issues"}>{repoFrom(repo) ? `Find a free one in ${name}` : "Find a free one"}</a></p>
    </> },
    { id: "say-hello", title: "Say what you plan to do", body: <>
      <p>Read the project's CONTRIBUTING file. It says how they like to work, and it's the first thing a reviewer will check. Unless it says otherwise, leave one short comment and start. You don't need to wait for permission.</p>
      <Term title="A comment that works">{`I can reproduce this on [version, operating system].\nI think it comes from [file or function].\nI'd like to fix it by [one sentence]. I'll open a pull request this week unless someone is already on it.`}</Term>
    </> },
    { id: "set-it-up", title: "Get it running on your machine", body: <>
      <p>A fork is your own copy on GitHub. A branch keeps this one change apart from everything else. Press <b>Fork</b> on the project's page, then:</p>
      <Term title="Terminal">{`git clone https://github.com/${you}/${name}.git\ncd ${name}\ngit remote add upstream https://github.com/${project}.git\ngit fetch upstream\ngit switch -c fix-the-bug upstream/HEAD`}</Term>
      <p>Now run the project's own tests before you change anything. If they fail already, you want to know that today, not in review.</p>
    </> },
    { id: "break-it-first", title: "Break it before you fix it", body: <>
      <p>Follow the report until you see the bug yourself. Then write a small test that fails because of it. That test proves you understood the problem, and later it proves you fixed it.</p>
      <p>Can't reproduce it? Say so in the thread with your version and system. That's a contribution too, and maintainers are grateful for it.</p>
    </> },
    { id: "make-it-small", title: "Make the smallest change that works", body: <>
      <p>Fix this bug and nothing else. No renaming, no tidying up, no reformatting the file. A ten-line change gets read today; a four-hundred-line one waits for a free weekend.</p>
      <p>Not sure where to look? <a href={repoFrom(repo) ? `/ask?repo=${encodeURIComponent(project)}` : "/ask"}>Ask the repo</a> in plain words and you'll get the lines that answer.</p>
    </> },
    { id: "open-the-pr", title: "Open the pull request", body: <>
      <Term title="Terminal">{`git add -p\ngit commit -m "Fix crash when the username has a backslash"\ngit push -u origin fix-the-bug`}</Term>
      <p>GitHub prints a link that opens the form. Say what was wrong, what you changed and how you checked. "Fixes" plus the number closes the issue when it's merged.</p>
      <Term title="Pull request description">{`Fixes #1234\n\nWhat was wrong: [one sentence]\nWhat I changed: [one sentence]\nHow I checked: added a test that fails without this change, and ran the full test suite.`}</Term>
    </> },
    { id: "get-it-merged", title: "Stay for the review", body: <>
      <p>Requests for changes are normal, and they mean someone is reading. Answer each one, push to the same branch, and the pull request updates itself. If the project has moved on meanwhile:</p>
      <Term title="Terminal">{`git fetch upstream\ngit rebase upstream/HEAD\ngit push --force-with-lease`}</Term>
      <p>Heard nothing for a week? One friendly comment is fine. Then pick your next issue in the same project. The second one is much faster.</p>
    </> },
  ], [repo, project, name, you]);

  return (
    <div className="pg">
      <SiteBar at="first" action={<a className="bar-go" href="/issues">Find an issue</a>} />
      <main className="pg-in">
        <header className="pg-head">
          <div>
            <h1>Your first open source<br />contribution, step by step.</h1>
            <p>Eight steps from "I'd like to help" to a merged pull request. Fill in your project and every command below is ready to paste.</p>
          </div>
          <Cells scene={ship} still={7} className="pg-count" label="A branch leaves main, a failing test goes green, and it merges." />
        </header>
        <div className="guide">
          <aside className="guide-side">
            <div className="mac">
              <div className="mac-bar"><i aria-hidden="true"><b /><b /><b /></i><span>Make it yours</span></div>
              <div className="find-fields">
                <label>Project<input value={repo} onChange={(e) => setRepo(e.target.value)} placeholder="owner/name or a link" autoComplete="off" spellCheck={false} /></label>
                <label>Your GitHub username<input value={me} onChange={(e) => setMe(e.target.value)} placeholder="octocat" autoComplete="off" spellCheck={false} /></label>
              </div>
            </div>
            <nav className="toc" aria-label="Steps"><ol>{steps.map((s, i) => <li key={s.id} data-done={done.includes(i) || undefined}><a href={`#${s.id}`}>{s.title}</a></li>)}</ol></nav>
          </aside>
          <article className="guide-main">
            <ol className="steps">{steps.map((s, i) => (
              <li key={s.id} id={s.id} data-done={done.includes(i) || undefined}>
                <div className="step-top"><h2>{s.title}</h2><button type="button" aria-pressed={done.includes(i)} onClick={() => tick(i)}>{done.includes(i) ? "Done" : "Mark done"}</button></div>
                {s.body}
              </li>))}</ol>
            <section className="gsoc" aria-labelledby="gsoc-h">
              <h2 id="gsoc-h">If you're aiming for Summer of Code 2027</h2>
              <p>Google pays contributors to work on open source with a mentor. You apply to an organisation with a proposal, and mentors remember who already showed up. These are <a href="https://developers.google.com/open-source/gsoc/timeline">Google's published dates</a>:</p>
              <dl><div><dt>18 February</dt><dd>Accepted organisations announced</dd></div><div><dt>15 to 30 March</dt><dd>You send your proposal</dd></div><div><dt>29 April</dt><dd>Accepted projects announced</dd></div><div><dt>24 May</dt><dd>Coding begins</dd></div></dl>
              <p>So use the weeks before that: choose one or two organisations that took part before, and get small pull requests merged there first.</p>
            </section>
            <section className="faq" aria-labelledby="faq-h"><h2 id="faq-h">Questions people ask</h2>{FAQ.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}</section>
          </article>
        </div>
      </main>
      <SiteFoot />
    </div>
  );
}
