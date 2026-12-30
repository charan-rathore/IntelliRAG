import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Cells } from "@/components/landing/squares/cells";
import { ship } from "@/components/landing/squares/scenes";
import { usePractice } from "@/components/practice-marks";
import { Rehearsal } from "@/components/rehearsal";
import { StartBox } from "@/components/start-box";
import { Branch } from "@/components/landing/squares/branch";
import { SiteBar } from "@/components/site-bar";
import { SiteFoot } from "@/components/site-foot";
import { repoFrom } from "@/lib/landing-repo";
import { BUGS } from "@/lib/practice/bugs";
import { page, SITE } from "@/lib/seo";

const TITLE = "How to make your first open source contribution (step by step)";
const ABOUT = "A practical guide to your first open source pull request: pick a project, find an issue nobody is fixing, set it up, write a failing test, open the PR and get it merged. With the exact git commands for your project.";
const PUBLISHED = "2026-12-23", UPDATED = "2026-12-28";

/** The questions people type into a search box, answered in the first sentence. */
const FAQ: Array<[string, string]> = [
  ["I've never used GitHub. Where do I start?", "With one small fix in the browser, because it needs nothing installed. Make a free GitHub account, open a project you like, find a spelling mistake or an unclear sentence in its README, and press the pencil to edit it. GitHub makes your own copy and walks you to a pull request. You can rehearse the whole thing at the top of this page first."],
  ["Do I need to be a good programmer to contribute to open source?", "No. You need to be able to read code patiently and follow instructions. Many first pull requests fix a confusing sentence in the docs, add a missing test, or correct an error message. Those get reviewed and merged like anything else."],
  ["How do I find a good first issue that isn't already taken?", "Search the issue number in the project's pull requests tab before you start. Labels like \"good first issue\" are often out of date: when we checked 72 issues that looked free across 16 popular projects, 30 already had an open pull request. The issue finder on this site does that check for you."],
  ["Do I have to ask before I start working on an issue?", "Read the project's CONTRIBUTING file first, because projects differ. Some assign issues, some ask you to comment, and many are happy for you to just open a pull request. If it isn't written down, one short comment saying what you plan to do is enough. For Google Summer of Code, always talk to the project first: Google says pull requests sent without that will likely get you rejected."],
  ["What if someone opens a pull request for my issue first?", "Look at theirs. If it's active, help it along: test it, or review it kindly. If it has been quiet for weeks, ask in the thread whether you can take over. Opening a second one without a word usually annoys everyone."],
  ["How long does it take for a pull request to be reviewed?", "Anything from an hour to a few weeks, since most maintainers are volunteers. If you've heard nothing after about a week, leave one polite comment. Projects that merged several outside pull requests this month will answer sooner than quiet ones."],
  ["Can I use AI to write my first contribution?", "Check the project's rules first: some welcome it, some want it disclosed, and some refuse it. Wherever it's allowed, you still have to understand every line, run the tests yourself and answer the review in your own words."],
  ["How do I get ready for Google Summer of Code 2027?", "Start contributing before applications open. Contributor applications run from 15 March to 30 March 2027, and accepted organisations are announced on 18 February. Two or three merged pull requests in a project, and maintainers who know your name, help more than a polished proposal alone."],
];

export const Route = createFileRoute("/first-contribution")({
  head: () => page({
    path: "/first-contribution", title: `${TITLE} | IntelliRAG`, description: ABOUT,
    data: [
      { "@type": "TechArticle", headline: TITLE, description: ABOUT, dateModified: UPDATED, datePublished: PUBLISHED, mainEntityOfPage: `${SITE}/first-contribution`, image: `${SITE}/og/first-contribution.jpg`, author: { "@type": "Person", name: "Charan Rathore", url: "https://github.com/charan-rathore" }, publisher: { "@type": "Organization", name: "IntelliRAG", url: SITE } },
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
  const { marks } = usePractice(), practised = BUGS.filter((b) => marks[b.id]).length;
  useEffect(() => {
    try { const d = JSON.parse(window.localStorage.getItem(DONE) ?? "[]") as unknown; if (Array.isArray(d)) setDone(d.filter((n): n is number => Number.isInteger(n))); } catch { /* start fresh */ }
    const asked = repoFrom(new URL(window.location.href).searchParams.get("repo") ?? ""); if (asked) setRepo(asked);
  }, []);
  const tick = (n: number) => setDone((all) => { const next = all.includes(n) ? all.filter((x) => x !== n) : [...all, n]; try { window.localStorage.setItem(DONE, JSON.stringify(next)); } catch { /* lasts as long as the page */ } return next; });
  const project = repoFrom(repo) ?? "OWNER/PROJECT", name = project.split("/")[1]!, you = /^[A-Za-z0-9-]{1,39}$/.test(me.trim()) ? me.trim() : "YOUR-USERNAME";

  const steps = useMemo((): Array<{ id: string; title: string; body: ReactNode }> => {
  const ask = (q: string) => `/ask?${new URLSearchParams({ repo: repoFrom(repo) ?? "pytest-dev/pytest", q })}`;
  return [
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
      <p>Read the project's CONTRIBUTING file. It says how they like to work, and it's the first thing a reviewer will check. Unless it says otherwise, leave one short comment and start.</p>
      <p><b>Aiming for Summer of Code?</b> Then talk first. Google warns that most projects want to hear from you before any pull request, and that skipping this <a href="https://developers.google.com/open-source/gsoc/faq" target="_blank" rel="noreferrer">will likely get you rejected</a>.</p>
      <Term title="A comment that works">{`I can reproduce this on [version, operating system].\nI think it comes from [file or function].\nI'd like to fix it by [one sentence]. I'll open a pull request this week unless someone is already on it.`}</Term>
    </> },
    { id: "set-it-up", title: "Get it running on your machine", body: <>
      <p>A fork is your own copy on GitHub. A branch keeps this one change apart from everything else. Press <b>Fork</b> on the project's page, then:</p>
      <Term title="Terminal">{`git clone https://github.com/${you}/${name}.git\ncd ${name}\ngit remote add upstream https://github.com/${project}.git\ngit fetch upstream\ngit remote set-head upstream --auto\ngit switch -c fix-the-bug upstream/HEAD`}</Term>
      <p>Now run the project's own tests before you change anything. If they fail already, you want to know that today, not in review.</p>
      <p>Don't know how? Ask it: <a href={ask("How do I run the tests?")}>how do I run the tests</a>, <a href={ask("How do I set up a development environment?")}>how do I set it up</a>.</p>
    </> },
    { id: "break-it-first", title: "Break it before you fix it", body: <>
      <p>Follow the report until you see the bug yourself. Then write a small test that fails because of it. That test proves you understood the problem, and later it proves you fixed it.</p>
      <p>Can't reproduce it? Say so in the thread with your version and system. That's a contribution too, and maintainers are grateful for it.</p>
      <p>Finding the line is a skill, and you can <a href="/practice">practise it on bugs that are already fixed</a>.</p>
    </> },
    { id: "make-it-small", title: "Make the smallest change that works", body: <>
      <p>Fix this bug and nothing else. No renaming, no tidying up, no reformatting the file. A ten-line change gets read today; a four-hundred-line one waits for a free weekend.</p>
      <p>Not sure where to look? <a href={repoFrom(repo) ? `/ask?repo=${encodeURIComponent(project)}` : "/ask"}>Ask the repo</a> in plain words and you'll get the lines that answer.</p>
    </> },
    { id: "open-the-pr", title: "Open the pull request", body: <>
      <Term title="Terminal">{`git add --intent-to-add .\ngit add -p`}</Term>
      <p>Git shows each change, new files too. Press <b>y</b> for the ones that belong to this fix and <b>n</b> for the rest. Then:</p>
      <Term title="Terminal">{`git commit -m "Fix crash when the username has a backslash"\ngit push -u origin fix-the-bug`}</Term>
      <p>GitHub prints a link that opens the form. <a href="/review">Paste it here first</a>. You'll see what your change missed, and answer the three questions a maintainer would ask. Your answers become the description.</p>
      <p>Writing it yourself? Say what was wrong, what you changed and how you checked. "Fixes" plus the number closes the issue when it's merged.</p>
      <Term title="Pull request description">{`Fixes #1234\n\nWhat was wrong: [one sentence]\nWhat I changed: [one sentence]\nHow I checked: added a test that fails without this change, and ran the full test suite.`}</Term>
    </> },
    { id: "get-it-merged", title: "Stay for the review", body: <>
      <p>Requests for changes are normal, and they mean someone is reading. Answer each one, push to the same branch, and the pull request updates itself. If the project has moved on meanwhile:</p>
      <Term title="Terminal">{`git fetch upstream\ngit rebase upstream/HEAD\ngit push --force-with-lease`}</Term>
      <p>Heard nothing for a week? One friendly comment is fine. With a few open at once, <a href="/review">type your username here</a> to see which ones are waiting on you. Then pick your next issue in the same project. The second one is much faster.</p>
    </> },
  ]; }, [repo, project, name, you]);

  const path: Array<{ to: string; name: string; what: string; got?: number; of?: number }> = [
    { to: "/practice", name: "Read broken code", what: "Find the line yourself in twelve real bugs that are already fixed.", got: practised, of: BUGS.length },
    { to: "#pick-a-project", name: "Get to know one project", what: "Choose it, run it, and ask it where things live.", got: done.filter((n) => n === 0 || n === 3).length, of: 2 },
    { to: "#find-a-free-issue", name: "Get one fix merged", what: "A free issue, a failing test, a small change.", got: done.filter((n) => n !== 0 && n !== 3).length, of: steps.length - 2 },
    { to: "#ordinary-issue", name: "Take an ordinary issue", what: "One without the beginner label, in the same project." },
    { to: "#help-others", name: "Help the next person", what: "Test their fix, answer their question. That's how maintainers start." },
  ];

  return (
    <div className="pg">
      <Branch tale="first" />
      <SiteBar at="first" action={<a className="bar-go" href="/issues">Find an issue</a>} />
      <main className="pg-in">
        <header className="pg-head">
          <div>
            <h1>Your first open source<br />contribution, step by step.</h1>
            <p>And what to do before and after it. Fill in your project and every command below is ready to paste.</p>
          </div>
          <Cells scene={ship} still={7} className="pg-count" label="A branch leaves main, a failing test goes green, and it merges." />
        </header>
        <StartBox />
        <Rehearsal />
        <ol className="path" aria-label="From your first line to a regular">{path.map((p) => (
          <li key={p.name} data-on={p.got ? "" : undefined} data-done={p.of && p.got === p.of ? "" : undefined}>
            <a href={p.to}>{p.name}</a><p>{p.what}</p>{!!p.got && <em>{p.got} of {p.of}</em>}
          </li>))}</ol>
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
            <section className="after" aria-labelledby="after-h">
              <h2 id="after-h">After the first one</h2>
              <p>In a study of 437 projects, newcomers who began with a beginner issue were <a href="https://arxiv.org/abs/2612.19582">less likely to move on to regular work</a> than those who didn't. So make the second one different.</p>
              <h3 id="ordinary-issue">Take an ordinary issue</h3>
              <p>Stay in the same project, because you already have it running. This time skip the beginner label and look for a bug report with clear steps to reproduce and a maintainer in the thread. It will take longer. It's also where you learn how the project is put together.</p>
              <p>Before you change anything, follow the code from what the user did to where it goes wrong, and write that path down. Put it in the pull request. Reviewers love it, and it's the part you'll remember.</p>
              <h3 id="help-others">Help the next person</h3>
              <p>You don't need permission to review. Pick an open pull request in an area you've touched, run it, and say what you saw:</p>
              <Term title="Terminal, with GitHub's gh tool">{`gh pr checkout 1234\n# run the tests, then try what the pull request says it fixes`}</Term>
              <Term title="A review that helps">{`Tried this on [system, version].\nBefore: [what happened]. After: [what happens now].\nThe tests pass here. I also tried [one case the description doesn't mention] and it [works / does this instead].`}</Term>
              <p>Do the same with new bug reports: try to reproduce them and post the smallest example you can. Many projects give triage rights to people who keep doing this, and that's often the first step to being a maintainer.</p>
            </section>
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
