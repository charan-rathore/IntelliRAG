import { useState } from "react";
import { LogoMark } from "@/components/brand/logo-mark";
import { Wordmark } from "@/components/brand/wordmark";
import { EvidenceDesk } from "./evidence-desk";
import { Hero } from "./hero";
import { Evals } from "./evals";
import { WorksWith } from "./bento";
import { Band, Journey, Win } from "./squares/blocks";
import { Brackets, Spine, useReading } from "./squares/spine";
import { Closing, Proof } from "./proof";
import { IssueTrail } from "./issue-trail";
import { Tried } from "./tried";
import {
  CONNECT,
  FAQ,
  LINKS,
} from "./landing-data";

/**
 * The public front door. The hero (hero.tsx) explains the product with no
 * background needed: ask a rental agreement a question, see the line. Then
 * the same thing on code, and the work in the order a developer meets it: a
 * real bug report followed to its fix, how an answer earns its citations, what
 * we tried and dropped, the measurements, how to wire it into an agent, and an
 * honest FAQ. Every number is generated from the product or from the runs in
 * eval/, never typed in. Pitch dark for everyone.
 */
export function Landing() {
  return (
    <div className="lp">
      <Nav />
      <main>
        <Spine />
        <Hero />
        <WorksWith />
        <Journey />
        <OnCode />
        <IssueTrail />
        <Proof />
        <details className="pr">
          <summary>See every run, and the ideas that lost</summary>
          <Evals />
          <Tried />
        </details>
        <Agents />
        <Faq />
        <Closing />
      </main>
      <Footer />
    </div>
  );
}

const NAV = [["journey", "What it does"], ["code", "How it works"], ["issue", "Fix an issue"], ["results", "Evals"], ["agents", "Agents"], ["faq", "FAQ"]] as const;
const NAV_IDS = NAV.map(([id]) => id);

function Nav() {
  const at = useReading(NAV_IDS as unknown as string[]);
  return (
    <header className="lp-nav-wrap">
      <nav className="lp-nav" aria-label="Primary">
        <a href="/" className="lp-brand" aria-label="IntelliRAG home">
          <LogoMark className="lp-brand-mark" />
          <Wordmark />
        </a>
        <div className="lp-nav-links">
          <Brackets watch={at} />
          {NAV.map(([id, label]) => <a key={id} href={`#${id}`} data-on={at === id || undefined} aria-current={at === id ? "location" : undefined}>{label}</a>)}
        </div>
        <div className="lp-nav-cta">
          <a className="lp-btn lp-btn-quiet" href={LINKS.repo} aria-label="IntelliRAG on GitHub">
            <i className="gh" aria-hidden="true" />
          </a>
          <a className="lp-btn lp-btn-solid" href="/lab">
            Open the lab
          </a>
        </div>
      </nav>
    </header>
  );
}

function OnCode() {
  return (
    <section id="code" aria-labelledby="lp-code">
      <Band id="lp-code" title="Watch it choose." lede="Every passage gets a score. The weak ones are dropped, and only what's left may be quoted." more={{ href: "/lab", label: "Try it in the lab" }} />
      <div className="in"><Win title="p-queue / readme.md"><EvidenceDesk /></Win></div>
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
    <section id="agents" className="in lp-agents" aria-labelledby="lp-agents">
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
      <div className="win lp-term">
        <div className="win-bar">
          <i className="win-lights" aria-hidden="true"><b /><b /><b /></i>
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

function Faq() {
  const groups = Object.keys(FAQ);
  const [group, setGroup] = useState(groups[0]);
  return (
    <section id="faq" className="in lp-faq" aria-labelledby="lp-faq">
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
          <a href={LINKS.githubIssues}>Real issues eval</a>
          <a href={LINKS.repoSupport}>Repo support eval</a>
          <a href={LINKS.codeSearch}>CoSQA code search</a>
          <a href={LINKS.ciQuality}>CI runs</a>
        </nav>
      </div>
      <div className="lp-footer-base">
        <span>© 2026 IntelliRAG · MIT licence</span>
        <a className="lp-foot-gh" href={LINKS.repo} aria-label="IntelliRAG on GitHub"><i className="gh" aria-hidden="true" /></a>
      </div>
    </footer>
  );
}
