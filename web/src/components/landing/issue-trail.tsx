import { Band, Win } from "./squares/blocks";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { Piece, TrailStep } from "@/lib/landing-issue";
import { TRAIL } from "./issue-data";
import { useReducedMotion } from "./evidence-desk";

/**
 * One real bug report, followed from the reporter's words to the fix. The
 * report stays put on the left; each step marks the words it used and a thread
 * runs from the mark to what it produced. Same grammar as the hero: yellow is
 * evidence, and nothing yellow appears that the source doesn't say.
 *
 * It plays through once when first seen, stops for good at the first click or
 * key, and shows the first step with no motion under reduced motion.
 */
const STEPS: Array<{ id: TrailStep; title: string }> = [
  { id: "read", title: "Read what the reporter gave you" },
  { id: "reproduce", title: "Break it the way they did" },
  { id: "locate", title: "Open the right file" },
  { id: "test", title: "Write the test that fails" },
  { id: "compare", title: "See how it really ended" },
];
const HOLD = 4200;

function Line({ pieces }: { pieces: Piece[] }) {
  return pieces.map((p, i) => (p.marks.length ? <mark key={i} className="it-mark" data-steps={p.marks.join(" ")}>{p.text}</mark> : <span key={i}>{p.text}</span>));
}

const base = (p: string) => p.split("/").pop()!;

const PANELS: Record<TrailStep, ReactNode> = {
  read: (
    <>
      <dl className="it-facts">
        <div><dt>It failed with</dt><dd><code>{TRAIL.error.split(":")[0]}</code></dd></div>
        <div><dt>On</dt><dd>{TRAIL.environment.join(", ")}</dd></div>
        {TRAIL.missing.map((m) => <div key={m} className="is-missing"><dt>Not in the report</dt><dd>{m}</dd></div>)}
      </dl>
      <p className="it-note">Gaps are listed as gaps. That last line is the question to ask in the thread.</p>
    </>
  ),
  reproduce: (
    <>
      <pre className="it-code"><code>{TRAIL.commands.join("\n")}</code></pre>
      <p className="it-note">Copied from the report, not rewritten. The report has two code blocks; the other one is the traceback, so it's kept as what you should see, not what to run.</p>
    </>
  ),
  locate: (
    <>
      <ol className="it-files">
        {TRAIL.leads.map((l, i) => <li key={l.path} className={i ? "" : "is-first"}><code>{l.path}</code></li>)}
      </ol>
      <p className="it-note">From {TRAIL.filesSearched} files. This lead rests on one word of the title, so it's labelled weak: read the file before you trust it.</p>
    </>
  ),
  test: (
    <>
      <p className="it-path"><code>{TRAIL.testFile}</code></p>
      <p className="it-note">The test file already exists, so the new test goes there. Run it before you fix anything. If it fails for a different reason than the report, you're testing something else.</p>
    </>
  ),
  compare: (
    <>
      <pre className="it-code it-diff"><code>{TRAIL.fix.hunk.filter((l) => /^[+-]/.test(l)).map((l, i) => <span key={i} className={l[0] === "+" ? "is-add" : "is-del"}>{l[0] + l.slice(13)}{"\n"}</span>)}</code></pre>
      <p className="it-note">
        <a href={TRAIL.fix.url}>Pull request #{TRAIL.fix.pr}</a> changed <code>{base(TRAIL.leads[0]!.path)}</code> and added its test to <code>{base(TRAIL.testFile!)}</code>, the two files these steps named. They were worked out from the report alone.
      </p>
    </>
  ),
};

export function IssueTrail() {
  const root = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const tabs = useRef<Array<HTMLButtonElement | null>>([]);
  const reduced = useReducedMotion();
  const [at, setAt] = useState(0);
  const [mode, setMode] = useState<"waiting" | "playing" | "held">("waiting");
  const [thread, setThread] = useState<string | null>(null);
  const step = STEPS[at]!.id;

  useEffect(() => {
    const el = root.current;
    if (!el || reduced) return;
    const io = new IntersectionObserver(([e]) => setMode((m) => (m === "held" ? m : e?.isIntersecting ? "playing" : "waiting")), { threshold: 0.45 });
    io.observe(el);
    return () => io.disconnect();
  }, [reduced]);
  useEffect(() => {
    if (mode !== "playing") return;
    if (at === STEPS.length - 1) { setMode("held"); return; }
    const id = window.setTimeout(() => setAt((n) => n + 1), HOLD);
    return () => window.clearTimeout(id);
  }, [mode, at]);

  // The thread: from the first words this step used, to what it made of them.
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const measure = () => {
      // The longest mark is the one the step rests on: the error, not the version.
      const from = [...el.querySelectorAll<HTMLElement>(".it-mark")].filter((m) => m.dataset.steps!.split(" ").includes(step))
        .sort((a, b) => b.textContent!.length - a.textContent!.length)[0];
      const to = panel.current;
      if (!from || !to || window.matchMedia("(max-width: 1080px)").matches) return setThread(null);
      const o = el.getBoundingClientRect(), rects = from.getClientRects(), a = rects[0], b = to.getBoundingClientRect();
      if (!a) return; // folded away: nothing to draw between
      // It leaves from the report's edge, so it never crosses the reporter's words.
      const x0 = el.firstElementChild!.getBoundingClientRect().right - o.left + 10, y0 = a.top + a.height / 2 - o.top, x1 = b.left - o.left, y1 = b.top - o.top + 26;
      const reach = (x1 - x0) * 0.6;
      setThread(`M${x0} ${y0}C${x0 + reach} ${y0} ${x1 - reach} ${y1} ${x1} ${y1}`);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    void document.fonts?.ready.then(measure);
    return () => ro.disconnect();
  }, [step]);

  const pick = useCallback((i: number) => { setMode("held"); setAt(i); }, []);
  const onKey = (e: KeyboardEvent) => {
    const to = { ArrowDown: at + 1, ArrowRight: at + 1, ArrowUp: at - 1, ArrowLeft: at - 1, Home: 0, End: STEPS.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const i = (to + STEPS.length) % STEPS.length;
    pick(i);
    tabs.current[i]?.focus();
  };

  return (
    <section id="issue" aria-labelledby="lp-issue">
      <Band id="lp-issue" title={<>From a stranger's bug report<br />to your pull request.</>} lede="A real pytest report from 2021, read as it was filed. The marked words are the ones each step used." more={{ href: "/issues", label: "Trace your own" }} />
      <div className="in"><Win title={`pytest-dev/pytest #${TRAIL.number}`}>
      <div ref={root} className="it" data-step={step}>
        <article className="it-report" aria-label={`pytest issue ${TRAIL.number}`}>
          <header>
            <h3><Line pieces={TRAIL.title} /> <a href={TRAIL.url}>#{TRAIL.number}</a></h3>
            <p>{TRAIL.author} opened this on {new Date(`${TRAIL.opened}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}</p>
          </header>
          {TRAIL.report.map((b, i) =>
            b.kind === "code"
              ? <pre key={i} tabIndex={0} aria-label="Code from the report"><code>{b.lines.map((l, k) => <span key={k} className="it-line"><Line pieces={l} />{"\n"}</span>)}</code></pre>
              : b.lines.map((l, k) => <p key={`${i}-${k}`}><Line pieces={l} /></p>),
          )}
        </article>
        {thread && <svg className="it-thread" aria-hidden="true"><path key={step} d={thread} pathLength={1} /></svg>}
        <div className="it-side">
          <div className="it-steps" role="tablist" aria-label="Steps" aria-orientation="vertical" onKeyDown={onKey}>
            {STEPS.map((s, i) => (
              <button key={s.id} ref={(el) => { tabs.current[i] = el; }} type="button" role="tab" id={`it-tab-${s.id}`} aria-controls="it-panel" aria-selected={i === at} tabIndex={i === at ? 0 : -1} className="it-step" onClick={() => pick(i)}>
                {s.title}
              </button>
            ))}
          </div>
          {/* All five panels share one cell, so the tallest sets the height and nothing moves. */}
          <div ref={panel} id="it-panel" role="tabpanel" aria-labelledby={`it-tab-${step}`} className="it-panels">
            {STEPS.map((s, i) => <div key={s.id} className="it-panel" data-on={i === at || undefined} aria-hidden={i !== at} inert={i !== at}>{PANELS[s.id]}</div>)}
          </div>
          <form className="it-try" action="/issues" method="get">
            <label htmlFor="it-repo">Now a repo you want to help with</label>
            <span><input id="it-repo" name="repo" required placeholder="owner/name" autoComplete="off" spellCheck={false} pattern="(https?://github\.com/)?[^\/\s]+/[^\/\s]+.*" title="owner/name, or a github.com link" /><button type="submit">Find an issue</button></span>
          </form>
        </div>
      </div>
      </Win></div>
    </section>
  );
}
