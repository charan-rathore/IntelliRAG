import { useEffect, useRef, useState } from "react";
import { LogoMark } from "@/components/brand/logo-mark";
import { Wordmark } from "@/components/brand/wordmark";
import { EvidenceDesk } from "./evidence-desk";
import { HowItWorks } from "./how-it-works";
import { consoleTarget } from "@/lib/landing-intent";
import {
  BENCHMARKS,
  CONNECT,
  FAQ,
  GATES,
  HERO_PROMPTS,
  LINKS,
  USE_CASES,
} from "./landing-data";

/**
 * The public front door. One headline, one input that is the product, then
 * the proof in the order a sceptical developer asks for it: why this matters,
 * what a run looks like, how it measures, what it's for, how to wire it into
 * an agent, how it's tested, and the honest FAQ. Every number lives in
 * landing-data.ts with its source. Pitch dark by default; follows a light
 * system setting (landing.css). The hero is the product working: the
 * evidence desk (evidence-desk.tsx) replays real retrieval on the demo README.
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
          <Wordmark />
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

function Hero() {
  const [mode, setMode] = useState<(typeof MODES)[number]["id"]>("ask");
  const [value, setValue] = useState("");
  // The placeholder is whatever the desk just answered or refused, so the
  // example beside the box is one click from being the visitor's own question.
  const [example, setExample] = useState<string>(HERO_PROMPTS[1]);
  const hint = MODES.find((m) => m.id === mode)?.hint;

  return (
    <section className="lp-hero" aria-labelledby="lp-title">
      <div className="lp-hero-copy">
        <h1 id="lp-title" className="lp-h1 lp-rise" style={{ animationDelay: "60ms" }}>
          Answers you can check, line by line.
        </h1>
        <p className="lp-lede lp-rise" style={{ animationDelay: "120ms" }}>
          Point IntelliRAG at a repo or a document. Each sentence of the answer links to the line that proves it. When
          the source doesn't say, you get a plain no.
        </p>
        <form
          className="lp-console lp-rise"
          style={{ animationDelay: "160ms" }}
          action="/lab"
          method="get"
          role="search"
          onSubmit={(e) => {
            // Without JavaScript the form still goes to /lab?q=…; with it, each
            // tab goes where it says (Search code opens the lab's code search).
            // An empty box asks the example on show.
            e.preventDefault();
            window.location.assign(consoleTarget(mode, value || (mode === "ask" ? example : "")));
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
              placeholder={mode === "ask" ? example : HERO_PROMPTS[0]}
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
            {hint}. The public demo runs on the pinned p-queue README: no sign-up, no key.
          </p>
        </form>
        <p className="lp-hero-links lp-rise" style={{ animationDelay: "220ms" }}>
          <a href="/lab">Open the full lab</a>
          <a href="#agents">Connect Claude Code, Codex or Hermes</a>
        </p>
      </div>
      <div className="lp-hero-desk lp-rise" style={{ animationDelay: "260ms" }}>
        <EvidenceDesk onQuestion={setExample} />
      </div>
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
        <h2 id="lp-problem" className="lp-h2 lp-problem-stat">
          A citation is not proof. Most people never click it.
        </h2>
        <div className="lp-problem-copy">
          <p className="lp-sub">
            In a 2026 audit of two commercial RAG products, 98% and 100% of their wrong answers came with citations
            attached (<a href={LINKS.citedWrongAnswers}>arXiv:2608.26385</a>). The retriever finds something on the
            topic, the model fills the gap, and a footnote makes it look checked.
          </p>
          <p className="lp-sub">
            IntelliRAG decides whether the evidence exists before any model runs. No passage clears the gate, no answer.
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

function Run() {
  return (
    <section id="run" className="lp-section" aria-labelledby="lp-run">
      <SectionHead
        id="lp-run"
        title="How an answer earns its citations"
        lede="Five steps, on the same question as the desk above. Every number comes from the product's own retrieval on the demo README."
      />
      <HowItWorks />
    </section>
  );
}

function Benchmarks() {
  const [ref, seen] = useInView<HTMLDivElement>();
  const fmt = (v: { value: number; show?: string }) => v.show ?? `${v.value}%`;
  return (
    <section id="benchmarks" className="lp-section" aria-labelledby="lp-bench">
      <SectionHead
        id="lp-bench"
        title="Measured, and re-run on every push"
        lede="No model runs in these numbers: they measure whether the right evidence reached the answer. Each line runs from the baseline to IntelliRAG on the same set, including the one where nothing changed."
      />
      {/* All results at once, on one 0–100 axis, so none hides behind a tab. */}
      <div ref={ref} className={`lp-bench ${seen ? "is-in" : ""}`}>
        <p className="lp-bench-axis" aria-hidden="true">
          <span>0</span>
          <span>50</span>
          <span>100</span>
        </p>
        <ol className="lp-bench-rows">
          {BENCHMARKS.map((r, i) => {
            const delta = r.ours.value - r.base.value;
            return (
              <li key={r.metric} className="lp-bench-row" style={{ ["--i" as string]: i }}>
                <a className="lp-bench-what" href={r.source}>
                  <span className="lp-bench-metric">{r.metric}</span>
                  <span className="lp-bench-set">{r.set}</span>
                </a>
                <span
                  className="lp-bench-track"
                  role="img"
                  aria-label={`${r.metric}: ${r.base.label} ${fmt(r.base)}, IntelliRAG ${r.ours.label} ${fmt(r.ours)}`}
                  style={{ ["--a" as string]: r.base.value / 100, ["--b" as string]: r.ours.value / 100 }}
                >
                  <i className="lp-bench-line" />
                  <i className="lp-bench-dot lp-bench-base" />
                  <i className="lp-bench-dot lp-bench-ours" />
                </span>
                <span className="lp-bench-vals">
                  <span title={r.base.label}>{fmt(r.base)}</span>
                  <span className="lp-bench-to" aria-hidden="true">
                    to
                  </span>
                  <b title={r.ours.label}>{fmt(r.ours)}</b>
                  <small className={delta > 0 ? "is-up" : ""}>{r.gain ?? (delta === 0 ? "no change" : `+${delta.toFixed(1)} points`)}</small>
                </span>
              </li>
            );
          })}
        </ol>
        <p className="lp-bench-key" aria-hidden="true">
          <i className="lp-bench-dot lp-bench-base" /> baseline
          <i className="lp-bench-dot lp-bench-ours" /> IntelliRAG
        </p>
        <p className="lp-small lp-bench-note">
          The code-link lift was tuned on sympy only and tested on pytest, sphinx, scikit-learn and django. Code search
          is lexical, with no model or GPU; dense code embeddings score higher on similar sets. The README questions
          were written by the project. The refusal is weaker when a question reuses the source's own words.
        </p>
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
      <p className="lp-after">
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
            <Wordmark />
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
    </footer>
  );
}
