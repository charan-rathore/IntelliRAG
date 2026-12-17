import { useEffect, useRef, useState } from "react";
import { LogoMark } from "@/components/brand/logo-mark";
import { DotField } from "./dot-field";
import { EvidenceField } from "./evidence-field";
import { consoleTarget } from "@/lib/landing-intent";
import {
  BENCHMARKS,
  CONNECT,
  FAQ,
  GATES,
  HERO_PROMPTS,
  LINKS,
  TRACE,
  TRACE_CASE,
  USE_CASES,
} from "./landing-data";

/**
 * The public front door. One headline, one input that is the product, then
 * the proof in the order a sceptical developer asks for it: why this matters,
 * what a run looks like, how it measures, what it's for, how to wire it into
 * an agent, how it's tested, and the honest FAQ. Every number lives in
 * landing-data.ts with its source. Pitch dark by default; follows a light
 * system setting (landing.css).
 */
export function Landing() {
  return (
    <div className="lp">
      <Nav />
      <main>
        <Hero />
        <Problem />
        <Run />
        <Benchmarks />
        <UseCases />
        <Agents />
        <Gates />
        <Faq />
      </main>
      <Footer />
    </div>
  );
}

function Nav() {
  return (
    <header className="lp-nav-wrap">
      <nav className="lp-nav" aria-label="Primary">
        <a href="/" className="lp-brand" aria-label="IntelliRAG home">
          <LogoMark className="lp-brand-mark" />
          <span>IntelliRAG</span>
        </a>
        <div className="lp-nav-links">
          <a href="#run">How it works</a>
          <a href="#benchmarks">Benchmarks</a>
          <a href="#agents">Agents</a>
          <a href="#faq">FAQ</a>
        </div>
        <div className="lp-nav-cta">
          <a className="lp-btn lp-btn-quiet" href={LINKS.repo}>
            GitHub
          </a>
          <a className="lp-btn lp-btn-ghost" href="/lab">
            Open the lab
          </a>
        </div>
      </nav>
    </header>
  );
}

const MODES = [
  { id: "ask", label: "Ask", hint: "Answers from the source, or a plain refusal" },
  { id: "search", label: "Search code", hint: "Ranks passages and functions" },
  { id: "issue", label: "Bug → file", hint: "Paste an issue, get the files that define it" },
] as const;

/** The console's visible label: the one thing a first visit should do. */
const LABELS: Record<(typeof MODES)[number]["id"], string> = {
  ask: "Ask about your documents",
  search: "Search the code",
  issue: "Paste a bug report",
};

function useTypewriter(lines: readonly string[], paused: boolean) {
  const [text, setText] = useState(lines[0]);
  useEffect(() => {
    if (paused || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let line = 0;
    let i = lines[0].length;
    let deleting = true;
    let hold = 40;
    const id = window.setInterval(() => {
      if (hold > 0) {
        hold--;
        return;
      }
      const target = lines[line];
      if (deleting) {
        i--;
        if (i <= 0) {
          deleting = false;
          line = (line + 1) % lines.length;
        }
      } else {
        i++;
        if (i >= lines[line].length) {
          deleting = true;
          hold = 55;
        }
      }
      setText((deleting ? target : lines[line]).slice(0, Math.max(0, i)));
    }, 38);
    return () => window.clearInterval(id);
  }, [lines, paused]);
  return text;
}

/** Kept empty for the headline and the question box (fractions of the hero). */
const HERO_CLEAR = { x: 0.5, y: 0.5, rx: 0.29, ry: 0.62 };

function Hero() {
  const [mode, setMode] = useState<(typeof MODES)[number]["id"]>("ask");
  const [value, setValue] = useState("");
  const [focused, setFocused] = useState(false);
  const typed = useTypewriter(HERO_PROMPTS, focused || value.length > 0);
  const hint = MODES.find((m) => m.id === mode)?.hint;
  const box = useRef<HTMLFormElement>(null);

  return (
    <section className="lp-hero" aria-labelledby="lp-title">
      <EvidenceField className="lp-hero-field" target={box} clear={HERO_CLEAR} />
      <h1 id="lp-title" className="lp-h1 lp-rise" style={{ animationDelay: "60ms" }}>
        Answers you can check,
        <br />
        <span className="lp-mark">line by line.</span>
      </h1>
      <p className="lp-lede lp-rise" style={{ animationDelay: "120ms" }}>
        Point IntelliRAG at a repo or a document. Every sentence links to the passage that proves it,
        and when the source doesn't say, it tells you instead of guessing.
      </p>
      <form
        ref={box}
        className="lp-console lp-rise"
        style={{ animationDelay: "160ms" }}
        action="/lab"
        method="get"
        role="search"
        onSubmit={(e) => {
          // Without JavaScript the form still goes to /lab?q=…; with it, each
          // tab goes where it says (Search code opens the lab's code search).
          e.preventDefault();
          window.location.assign(consoleTarget(mode, value));
        }}
      >
        <div className="lp-console-head">
          <label htmlFor="lp-q" className="lp-console-label">
            <span key={mode} className="lp-swap">
              {LABELS[mode]}
            </span>
          </label>
          <div className="lp-tabs" role="tablist" aria-label="What to do">
            {MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                role="tab"
                aria-selected={mode === m.id}
                className="lp-tab"
                onClick={() => setMode(m.id)}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
        <div className="lp-console-row">
          <svg className="lp-console-icon" viewBox="0 0 20 20" aria-hidden="true">
            <path d="M7 4H4v12h3M13 4h3v12h-3" fill="none" stroke="currentColor" strokeWidth="1.6" />
            <rect x="7.5" y="9" width="5" height="2.4" rx="0.6" fill="var(--acc)" />
          </svg>
          <input
            id="lp-q"
            name="q"
            autoComplete="off"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            placeholder={typed}
            aria-describedby="lp-q-hint"
            className="lp-console-input"
          />
          <button type="submit" className="lp-console-go">
            <span>Ask</span>
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path d="M4 10h11M11 5l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="2" />
            </svg>
          </button>
        </div>
        <p id="lp-q-hint" className="lp-console-hint">
          {hint}. Runs on the pinned p-queue README in the public demo: no sign-up, no key.
        </p>
      </form>
      <p className="lp-hero-links lp-rise" style={{ animationDelay: "220ms" }}>
        <a href="/lab">Open the full lab</a>
        <a href="#agents">Connect Claude Code, Codex or Hermes</a>
      </p>
    </section>
  );
}

function useInView<T extends Element>() {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setSeen(true);
          io.disconnect();
        }
      },
      { rootMargin: "0px 0px -15% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return [ref, seen] as const;
}

function SectionHead({ id, title, lede }: { id: string; title: string; lede?: string }) {
  return (
    <div className="lp-head">
      <h2 id={id} className="lp-h2">
        {title}
      </h2>
      {lede && <p className="lp-sub">{lede}</p>}
    </div>
  );
}

function Problem() {
  const [ref, seen] = useInView<HTMLDivElement>();
  return (
    <section className="lp-section" aria-labelledby="lp-problem">
      <div ref={ref} className={`lp-problem ${seen ? "is-in" : ""}`}>
        <div className="lp-problem-stat">
          <p className="lp-big">
            98<span>%</span>
          </p>
          <p className="lp-big-cap">
            of one commercial RAG product's wrong answers came with citations attached. The other: 100%.{" "}
            <a href={LINKS.citedWrongAnswers}>arXiv:2608.26385</a>
          </p>
        </div>
        <div className="lp-problem-copy">
          <h2 id="lp-problem" className="lp-h2">
            A citation is not proof. Most people never click it.
          </h2>
          <p className="lp-sub">
            The retriever finds something on the topic, the model fills the gap, and a footnote makes it look
            checked. IntelliRAG decides whether the evidence exists before any model runs. No passage clears
            the gate, no answer.
          </p>
          <ul className="lp-checks">
            <li>Every sentence carries the passage it came from</li>
            <li>A refusal when nothing in the source supports it</li>
            <li>The question words no passage contains, listed under every answer</li>
          </ul>
        </div>
      </div>
    </section>
  );
}

/** The three steps, each shown on the real p-queue README, not on placeholders. */
const SPLIT_LINES = [
  { t: "### timeout", h: true },
  { t: "Type: `number`" },
  { t: "Per-operation timeout in milliseconds." },
  { cut: true },
  { t: "### throwOnTimeout", h: true },
  { t: "Type: `boolean`  Default: `false`" },
  { t: "Whether or not a timeout is considered an" },
] as const;

const GATE = [
  { name: ".onIdle()", w: 92, kept: true },
  { name: ".onPendingZero()", w: 71, kept: true },
  { name: ".onEmpty()", w: 64, kept: true },
  { name: ".clear()", w: 31, kept: false },
  { name: "timeout", w: 22, kept: false },
] as const;

function Steps() {
  const [ref, seen] = useInView<HTMLDivElement>();
  return (
    <div ref={ref} className={`lp-steps ${seen ? "is-in" : ""}`}>
      <article className="lp-card lp-step">
        <div className="lp-scene lp-scene-doc" aria-hidden="true">
          <div className="lp-doc">
            {SPLIT_LINES.map((l, i) =>
              "cut" in l ? (
                <span key={i} className="lp-doc-cut" style={{ ["--i" as string]: i }} />
              ) : (
                <span key={i} className={"h" in l ? "lp-doc-h" : ""}>
                  {l.t}
                </span>
              ),
            )}
          </div>
        </div>
        <h3 className="lp-h3">
          <span className="lp-step-n">1</span>Split the source into passages
        </h3>
        <p className="lp-small">Pinned to a commit, cut where the document's own headings and code blocks fall, never mid-word.</p>
      </article>
      <article className="lp-card lp-step">
        <div className="lp-scene" aria-hidden="true">
          <ol className="lp-pick">
            {GATE.map((g, i) => (
              <li key={g.name} className={g.kept ? "is-kept" : ""} style={{ ["--w" as string]: `${g.w}%`, ["--i" as string]: i }}>
                <span className="lp-pick-name">{g.name}</span>
                <span className="lp-pick-bar">
                  <i />
                </span>
              </li>
            ))}
            <b className="lp-pick-line" />
          </ol>
        </div>
        <h3 className="lp-h3">
          <span className="lp-step-n">2</span>Keep only what supports it
        </h3>
        <p className="lp-small">Keyword search, an optional dense match, a calibrated rerank, then the gate decides what may be cited.</p>
      </article>
      <article className="lp-card lp-step">
        <div className="lp-scene lp-scene-cite" aria-hidden="true">
          <p className="lp-cite-answer">
            Use <code>.onIdle()</code>, which waits for running jobs&nbsp;too<span className="lp-cite">1</span>
          </p>
          <span className="lp-cite-thread" />
          <p className="lp-cite-source">
            <span className="lp-cite-src">README.md · .onIdle()</span>
            <mark>{TRACE_CASE.quote}</mark>
          </p>
        </div>
        <h3 className="lp-h3">
          <span className="lp-step-n">3</span>Tie every sentence to its proof
        </h3>
        <p className="lp-small">Click a citation and its passage lights up. No passage, no claim.</p>
      </article>
    </div>
  );
}

function Run() {
  const [ref, seen] = useInView<HTMLDivElement>();
  return (
    <section id="run" className="lp-section" aria-labelledby="lp-run">
      <SectionHead
        id="lp-run"
        title="Evidence first. Words second."
        lede="A real run on the p-queue README: eval case “completion”, timed per stage on a local CPU, before any model."
      />
      <div ref={ref} className={`lp-run ${seen ? "is-in" : ""}`}>
        <div className="lp-run-stat lp-card">
          <p className="lp-big lp-big-acc">
            5<span>/5</span>
          </p>
          <p className="lp-big-cap">questions the source can't answer were refused, with no citations made up.</p>
          <a className="lp-link" href={LINKS.repoSupport}>
            See the run
          </a>
        </div>
        <div className="lp-trace lp-card">
          <div className="lp-trace-body">
            <div className="lp-trace-top">
              <span className="lp-mono">“{TRACE_CASE.question}”</span>
              <span className="lp-pill lp-pill-ok">cited</span>
            </div>
            <ol className="lp-trace-list">
              {TRACE.map((s, i) => (
                <li key={s.label} style={{ transitionDelay: `${200 + i * 260}ms` }}>
                  <span className="lp-mono lp-faint">{s.t}</span>
                  <span className={`lp-trace-dot ${i === TRACE.length - 1 ? "is-acc" : ""}`} aria-hidden="true" />
                  <span>{s.label}</span>
                  <span className="lp-mono lp-faint lp-trace-tail">{s.tail}</span>
                </li>
              ))}
            </ol>
            <p className="lp-trace-end lp-mono" style={{ transitionDelay: `${260 * TRACE.length + 300}ms`, ["--d" as string]: `${260 * TRACE.length + 300}ms` }}>
              <span className="lp-cite">1</span> <b>{TRACE_CASE.api}</b> <mark>{TRACE_CASE.quote}</mark>
            </p>
          </div>
        </div>
      </div>
      <Steps />
    </section>
  );
}

function Benchmarks() {
  const [tab, setTab] = useState(BENCHMARKS[0].id);
  const bench = BENCHMARKS.find((b) => b.id === tab) ?? BENCHMARKS[0];
  const DOTS = 48;
  return (
    <section id="benchmarks" className="lp-section" aria-labelledby="lp-bench">
      <SectionHead
        id="lp-bench"
        title="Measured on real issues, re-run on every push."
        lede="No model runs in these numbers. They measure whether the right evidence reached the answer."
      />
      <div className="lp-window">
        <div className="lp-window-bar">
          <div className="lp-tabs lp-tabs-flat" role="tablist" aria-label="Benchmark">
            {BENCHMARKS.map((b) => (
              <button key={b.id} type="button" role="tab" aria-selected={tab === b.id} className="lp-tab" onClick={() => setTab(b.id)}>
                {b.tab}
              </button>
            ))}
          </div>
          <a className="lp-link lp-window-link" href={bench.source}>
            Raw runs
          </a>
        </div>
        <div className="lp-chart" key={bench.id}>
          <p className="lp-chart-title">{bench.title}</p>
          <div className="lp-bars">
            {bench.bars.map((b, bi) => {
              const filled = Math.round((b.value / bench.max) * DOTS);
              return (
                <div key={b.label} className={`lp-bar ${b.ours ? "is-ours" : ""}`}>
                  <span className="lp-bar-label">{b.label}</span>
                  <span className="lp-bar-dots" role="img" aria-label={`${b.label}: ${b.value}${bench.unit}`}>
                    {Array.from({ length: DOTS }, (_, i) => (
                      <i key={i} className={i < filled ? "on" : ""} style={{ animationDelay: `${bi * 90 + i * 12}ms` }} />
                    ))}
                  </span>
                  <span className="lp-bar-val lp-mono">
                    {b.value}
                    {bench.unit}
                  </span>
                </div>
              );
            })}
          </div>
          <p className="lp-chart-note">{bench.note}</p>
        </div>
      </div>
    </section>
  );
}

function UseCases() {
  return (
    <section className="lp-section" aria-labelledby="lp-uses">
      <SectionHead id="lp-uses" title="For the moments you'd normally skip checking." />
      {/* A list, not a card grid: each row is a moment and the thing you'd
          actually type in it, and the whole row opens that question. */}
      <ul className="lp-uses">
        {USE_CASES.map((u) => (
          <li key={u.who}>
            <a className="lp-use" href={u.href}>
              <span className="lp-use-text">
                <span className="lp-h3">{u.who}</span>
                <span className="lp-small">{u.what}</span>
              </span>
              <span className="lp-use-ask">
                <span className="lp-use-q">{u.ask}</span>
                <svg viewBox="0 0 20 20" aria-hidden="true">
                  <path d="M4 10h11M11 5l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.6" />
                </svg>
              </span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

const AGENT_TABS = [
  { id: "claude", label: "Claude Code", body: CONNECT.claude },
  { id: "codex", label: "Codex", body: CONNECT.codex },
  { id: "hermes", label: "Hermes", body: CONNECT.hermes },
  { id: "prompt", label: "Prompt", body: CONNECT.prompt },
] as const;

function Agents() {
  const [tab, setTab] = useState<(typeof AGENT_TABS)[number]["id"]>("claude");
  const [copied, setCopied] = useState(false);
  const body = AGENT_TABS.find((t) => t.id === tab)?.body ?? "";
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(body);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      setCopied(false);
    }
  };
  return (
    <section id="agents" className="lp-section lp-agents" aria-labelledby="lp-agents">
      <div className="lp-agents-copy">
        <h2 id="lp-agents" className="lp-h2">
          Give your agent a source check.
        </h2>
        <p className="lp-sub">
          Before Claude Code, Codex or Hermes quotes a README in a PR or a reply, it asks IntelliRAG and gets
          passages or a refusal. Same retrieval, gate and packing as the lab. No keys.
        </p>
        <ul className="lp-tools" aria-label="Tools">
          {CONNECT.tools.map((t) => (
            <li key={t} className="lp-mono">
              {t}
            </li>
          ))}
        </ul>
      </div>
      <div className="lp-window lp-term">
        <div className="lp-window-bar">
          <div className="lp-tabs lp-tabs-flat" role="tablist" aria-label="Agent">
            {AGENT_TABS.map((t) => (
              <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className="lp-tab" onClick={() => setTab(t.id)}>
                {t.label}
              </button>
            ))}
          </div>
          <button type="button" className="lp-copy" onClick={copy} aria-live="polite">
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
        <pre className="lp-code" key={tab}>
          <code>{body}</code>
        </pre>
        <p className="lp-term-foot lp-mono lp-faint">
          {tab === "prompt" ? "Paste into your agent's instructions." : "Needs Node 20 or newer."}{" "}
          <a className="lp-link" href={LINKS.skill}>
            Agent skill
          </a>
        </p>
      </div>
    </section>
  );
}

function Gates() {
  const [ref, seen] = useInView<HTMLUListElement>();
  return (
    <section className="lp-section" aria-labelledby="lp-gates">
      <SectionHead
        id="lp-gates"
        title="If a number drops, the build fails."
        lede="Every push runs the same checks. They're public, so you can see the last run before you trust it."
      />
      <ul ref={ref} className={`lp-gates ${seen ? "is-in" : ""}`}>
        {GATES.map((g, i) => (
          <li key={g.name} style={{ transitionDelay: `${i * 90}ms` }}>
            <span className="lp-gate-ok" aria-hidden="true">
              <svg viewBox="0 0 16 16">
                <path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" strokeWidth="1.8" />
              </svg>
            </span>
            <span className="lp-gate-name">{g.name}</span>
            <span className="lp-mono lp-faint">{g.detail}</span>
          </li>
        ))}
      </ul>
      <p className="lp-center">
        <a className="lp-link" href={LINKS.ciQuality}>
          Latest Web RAG quality run
        </a>
      </p>
    </section>
  );
}

function Faq() {
  const groups = Object.keys(FAQ);
  const [group, setGroup] = useState(groups[0]);
  return (
    <section id="faq" className="lp-section lp-faq" aria-labelledby="lp-faq">
      <div className="lp-faq-head">
        <h2 id="lp-faq" className="lp-h2">
          Frequently asked questions
        </h2>
        <p className="lp-sub">Including where it falls short.</p>
        <a className="lp-btn lp-btn-ghost" href="/lab">
          Try it on the demo
        </a>
      </div>
      <div>
        <div className="lp-tabs lp-tabs-pill" role="tablist" aria-label="FAQ topic">
          {groups.map((g) => (
            <button key={g} type="button" role="tab" aria-selected={group === g} className="lp-tab" onClick={() => setGroup(g)}>
              {g}
            </button>
          ))}
        </div>
        <div className="lp-qa" key={group}>
          {FAQ[group].map((f) => (
            <details key={f.q}>
              <summary>
                {f.q}
                <span aria-hidden="true">+</span>
              </summary>
              <p>{f.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="lp-footer">
      <div className="lp-footer-grid">
        <div>
          <a href="/" className="lp-brand">
            <LogoMark className="lp-brand-mark" />
            <span>IntelliRAG</span>
          </a>
          <p className="lp-small">Answers from your sources, with the line that proves each one. Or an honest no.</p>
        </div>
        <nav aria-label="Product">
          <p className="lp-foot-h">Product</p>
          <a href="/lab">The lab</a>
          <a href="/issues">Bug → file</a>
          <a href="/walkthrough">Walkthrough</a>
        </nav>
        <nav aria-label="Developers">
          <p className="lp-foot-h">Developers</p>
          <a href="#agents">MCP server</a>
          <a href={LINKS.skill}>Agent skill</a>
          <a href={LINKS.repo}>Source code</a>
        </nav>
        <nav aria-label="Evidence">
          <p className="lp-foot-h">Evidence</p>
          <a href={LINKS.githubIssues}>GitHub issues eval</a>
          <a href={LINKS.repoSupport}>Repo support eval</a>
          <a href={LINKS.codeSearch}>CoSQA code search</a>
          <a href={LINKS.ciQuality}>CI runs</a>
        </nav>
      </div>
      <div className="lp-footer-base">
        <span>© 2026 IntelliRAG · MIT licence</span>
        <a href={LINKS.repo}>github.com/charan-rathore/IntelliRAG</a>
      </div>
      <DotField className="lp-wordmark" mode="word" word="intellirag" gap={9} radius={2.2} />
    </footer>
  );
}
