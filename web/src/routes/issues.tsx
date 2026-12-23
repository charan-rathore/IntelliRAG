import { createFileRoute, Link } from '@tanstack/react-router';
import { LogoMark } from '@/components/brand/logo-mark';
import { Wordmark } from '@/components/brand/wordmark';
import { useEffect, useRef, useState, type FormEvent } from 'react';

type Reason = { sign: '+' | '-'; text: string };
type Lead = { path: string; why: string; strength: 'named' | 'trace' | 'symbol' | 'lexical' };
type Step = { title: string; detail: string; evidence: 'issue' | 'repo' | 'missing' };
type Pick = {
  number: number; title: string; url: string; labels: string[]; score: number; pickable: boolean;
  reasons: Reason[]; leads: Lead[]; guide: Step[]; missing: string[];
  seenElsewhere: Array<{ title: string; url: string; snippet: string }>;
};
type Result = {
  repo: string; testCommand: string | null; considered: number; alreadyBeingFixed: number; notes: string[];
  profile: { login: string; languages: string[]; mergedPrCount: number } | null;
  picks: Pick[];
};

export const Route = createFileRoute('/issues')({
  head: () => ({ meta: [
    { title: "Find an open source issue that's really free to fix. IntelliRAG" },
    { name: 'description', content: 'Name a GitHub project. Get a short list of issues nobody is fixing yet, the files to open, and the steps to a first pull request.' },
  ] }),
  component: IssueScout,
});

/** Active projects with issues marked for newcomers. */
const TRY = ['pytest-dev/pytest', 'scikit-learn/scikit-learn', 'kivy/kivy', 'kserve/kserve'];
const EVIDENCE_LABEL: Record<Step['evidence'], string> = { issue: 'from the issue', repo: 'from the repo', missing: 'not in the issue' };

function IssueScout() {
  const [repo, setRepo] = useState('');
  const [user, setUser] = useState('');
  const [first, setFirst] = useState(true);
  const [state, setState] = useState<{ status: 'idle' | 'loading' } | { status: 'error'; message: string } | { status: 'done'; result: Result }>({ status: 'idle' });

  // /issues?repo=owner/name (the landing's box) runs that search on arrival.
  const arrived = useRef(false);
  useEffect(() => {
    if (arrived.current) return;
    arrived.current = true;
    const asked = new URL(window.location.href).searchParams.get('repo')?.trim().slice(0, 200);
    if (!asked) return;
    setRepo(asked);
    void scout(asked, '', true);
  }, []);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (repo.trim()) void scout(repo, user, first);
  }

  async function scout(repo: string, user: string, first: boolean) {
    setState({ status: 'loading' });
    try {
      const params = new URLSearchParams({ repo: repo.trim(), limit: '5' });
      if (user.trim()) params.set('user', user.trim());
      if (first) params.set('first', '1');
      const res = await fetch(`/api/issues?${params}`);
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setState({ status: 'done', result: body as Result });
    } catch (error) {
      setState({ status: 'error', message: error instanceof Error ? error.message : 'Something went wrong.' });
    }
  }

  return <main className="min-h-dvh bg-bg px-4 py-6 text-fg sm:px-8 sm:py-10">
    <div className="mx-auto max-w-4xl">
      <nav className="flex flex-wrap items-center justify-between gap-3 text-sm" aria-label="Issue Scout navigation">
        <Link to="/" className="inline-flex min-h-11 items-center gap-2.5 font-medium"><LogoMark className="size-7" /><Wordmark /></Link>
        <Link to="/lab" className="inline-flex min-h-11 items-center text-muted hover:text-fg">Ask a repo instead</Link>
      </nav>

      <header className="mt-10 sm:mt-14">
        <h1 className="font-display text-4xl font-medium leading-[1.05] tracking-[-0.04em] sm:text-6xl">Find an issue that's<br />really free to fix.</h1>
        <p className="mt-5 max-w-2xl text-base leading-relaxed text-muted">Name a project you'd like to help. You get a short list of issues, the files to open, and the steps to a first pull request. Anything someone is already fixing is left out: on 16 popular projects, that was 30 of the 72 issues that looked free.</p>
      </header>

      <form onSubmit={submit} className="mt-8 grid gap-3 rounded-xl border border-border bg-surface p-4 sm:grid-cols-[2fr_1fr_auto] sm:items-end sm:p-5">
        <label className="grid gap-1.5 text-sm"><span className="text-muted">Repository</span>
          <input value={repo} onChange={e => setRepo(e.target.value)} required placeholder="owner/name or github.com URL" className="min-h-11 rounded-md border border-border bg-bg px-3 font-mono text-sm" autoComplete="off" spellCheck={false} />
        </label>
        <label className="grid gap-1.5 text-sm"><span className="text-muted">Your GitHub username <span className="text-subtle">(optional)</span></span>
          <input value={user} onChange={e => setUser(e.target.value)} placeholder="octocat" className="min-h-11 rounded-md border border-border bg-bg px-3 font-mono text-sm" autoComplete="off" spellCheck={false} />
        </label>
        <button type="submit" disabled={state.status === 'loading'} className="min-h-11 rounded-md bg-action px-5 text-sm font-medium text-primary-fg transition-colors hover:bg-action-hover disabled:opacity-60">
          {state.status === 'loading' ? 'Reading issues…' : 'Find my issue'}
        </button>
        <label className="flex min-h-11 items-center gap-3 text-sm text-muted sm:col-span-3"><input type="checkbox" checked={first} onChange={e => setFirst(e.target.checked)} className="size-4 accent-[#2ea043]" />This is one of my first contributions, so put beginner issues first</label>
      </form>
      <p className="mt-4 flex flex-wrap items-center gap-2 text-sm text-muted">Try
        {TRY.map(r => <button key={r} type="button" onClick={() => { setRepo(r); void scout(r, user, first); }} className="min-h-9 rounded-full border border-border px-3 font-mono text-xs text-fg hover:border-ink-line">{r}</button>)}
      </p>

      <div aria-live="polite" className="mt-8">
        {state.status === 'error' ? <p role="alert" className="rounded-lg border border-bad/40 bg-raised p-4 text-sm text-bad">{state.message}</p> : null}
        {state.status === 'done' ? <Results result={state.result} /> : null}
      </div>

      <p className="mt-12 border-t border-border pt-5 text-xs leading-relaxed text-muted">How it ranks: issues with an open pull request, an assignee or a claim in the comments drop out. Of the rest, bugs that are reproducible from the report, recent, and close to the languages and work in your merged PRs rank higher (after PFIRec, ASE 2023). File leads come from stack traces, the files and modules a report names, and the files that define the names it uses; on 170 real bugs the right file was first for 40% and in the top five for 56%, so read before you trust. "Seen elsewhere" links are web results for the error message; they're leads to read, not evidence.</p>
    </div>
  </main>;
}

function Results({ result }: { result: Result }) {
  return <section>
    <p className="text-sm text-muted">
      Read {result.considered} open issues in <span className="font-mono text-fg">{result.repo}</span>
      {result.profile ? <> for <span className="font-mono text-fg">{result.profile.login}</span> ({result.profile.languages.join(', ') || 'no public languages'}, {result.profile.mergedPrCount} merged PRs)</> : null}.
      {result.alreadyBeingFixed ? <> Left out <span className="text-fg">{result.alreadyBeingFixed}</span> that already have a pull request open.</> : null}
      {result.testCommand ? <> Tests run with <code className="font-mono text-fg">{result.testCommand}</code>.</> : null}
    </p>
    {result.notes.map(n => <p key={n} className="mt-2 text-sm text-warn">{n}</p>)}
    {result.picks.length === 0 ? <p className="mt-6 text-sm text-muted">No open issues to rank.</p> : null}
    <ol className="mt-6 space-y-5">
      {result.picks.map((pick, i) => <li key={pick.number} className={`rounded-xl border bg-surface p-5 ${pick.pickable ? 'border-border' : 'border-border opacity-70'}`}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg leading-snug"><span className="mr-2 font-mono text-sm text-muted">{i + 1}.</span><a href={pick.url} className="underline decoration-ink-line underline-offset-4 hover:decoration-primary" target="_blank" rel="noreferrer">#{pick.number} {pick.title}</a></h2>
          <span className={`font-mono text-xs ${pick.pickable ? 'text-good' : 'text-bad'}`}>{pick.pickable ? 'open to pick up' : 'not free right now'}</span>
        </div>
        {pick.labels.length ? <p className="mt-2 flex flex-wrap gap-1.5">{pick.labels.map(l => <span key={l} className="rounded-xs bg-raised px-2 py-0.5 text-xs text-muted">{l}</span>)}</p> : null}
        <ul className="mt-4 space-y-1.5 text-sm">
          {pick.reasons.map(r => <li key={r.text} className="flex gap-2"><span aria-hidden className={r.sign === '+' ? 'text-good' : 'text-warn'}>{r.sign === '+' ? '✓' : '!'}</span><span className={r.sign === '+' ? 'text-fg' : 'text-muted'}>{r.text}</span></li>)}
        </ul>
        <details className="mt-4 rounded-lg border border-border bg-bg p-4" open={i === 0}>
          <summary className="min-h-9 cursor-pointer text-sm font-medium">How to take it on</summary>
          <ol className="mt-3 space-y-4">
            {pick.guide.map((step, n) => <li key={step.title}>
              <h3 className="flex flex-wrap items-baseline gap-2 text-sm font-medium"><span className="font-mono text-xs text-primary">{n + 1}</span>{step.title}<span className={`font-mono text-[12px] ${step.evidence === 'missing' ? 'text-warn' : 'text-subtle'}`}>{EVIDENCE_LABEL[step.evidence]}</span></h3>
              <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-muted">{step.detail}</p>
            </li>)}
          </ol>
          {pick.seenElsewhere.length ? <div className="mt-4 border-t border-border pt-3">
            <p className="text-xs font-medium text-muted">Seen elsewhere (web results, not evidence)</p>
            <ul className="mt-2 space-y-1 text-sm">{pick.seenElsewhere.map(h => <li key={h.url}><a className="text-primary underline" href={h.url} target="_blank" rel="noreferrer nofollow">{h.title}</a></li>)}</ul>
          </div> : null}
        </details>
      </li>)}
    </ol>
  </section>;
}
