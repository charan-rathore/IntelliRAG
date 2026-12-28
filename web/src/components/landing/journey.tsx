import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { TRAIL } from "./issue-data";
import { ASKED, CODE, COMMANDS, WEEK, type Command } from "./journey-data";
import { Band } from "./squares/blocks";
import { LOOKED, TAKEN } from "./squares/scenes";

/* ------------------------------------------------- the contributor ---- */

/** Drawn in the page's own squares: hair h, skin s, eye o, hoodie g and its light edge G, legs l, laptop w. */
const HEAD = ["..hhhh..", ".hhhhhh.", ".hssssh.", ".sossos.", ".ssssss."];
const STAND = [...HEAD, "..gggg..", ".gGggGg.", ".gggggg.", ".swwwws.", "..gggg..", "..l..l..", "..l..l.."];
const STEP = [...HEAD, "..gggg..", ".gGggGg.", ".gggggg.", ".swwwws.", "..gggg..", ".l....l.", ".l....l."];
const CHEER = [...HEAD.slice(0, 4), "ssssssss", "g.gggg.g", "ggGggGgg", "..gggg..", "..gggg..", "..gggg..", "..l..l..", "..l..l.."];
const GREEN: Record<string, string> = { h: "#1a7f37", s: "#d2f5da", o: "#04140a", g: "#3fb950", G: "#aceebb", l: "#116329", w: "#f3f6f4" };
function Person({ pose, left }: { pose: "stand" | "step" | "cheer"; left: boolean }) {
  const rows = pose === "cheer" ? CHEER : pose === "step" ? STEP : STAND;
  return <svg viewBox="0 0 8 12" width="48" height="72" style={{ transform: left ? "scaleX(-1)" : undefined }}>{rows.flatMap((r, y) => [...r].map((c, x) => c === "." ? null : <rect key={`${x}${y}`} className={c === "o" ? "jn-eye" : undefined} x={x + 0.06} y={y + 0.06} width="0.88" height="0.88" rx="0.16" fill={GREEN[c]} />))}</svg>;
}

/** main runs straight. The work leaves it after the first stop and comes back at the last. The contributor walks it. */
function Road({ at, go }: { at: number; go: (n: number) => void }) {
  const box = useRef<HTMLDivElement>(null), line = useRef<SVGPathElement>(null), lit = useRef<SVGPathElement>(null), who = useRef<HTMLDivElement>(null), where = useRef(0);
  const [w, setW] = useState(1100), [pose, setPose] = useState<"stand" | "step" | "cheer">("stand"), [left, setLeft] = useState(false);
  const H = 146, M = 118, B = 88, x = (n: number) => (w * (2 * n + 1)) / 8, bend = Math.min(60, w / 14), a = (x(0) + x(1)) / 2, b = (x(2) + x(3)) / 2;
  const way = `M0 ${M}H${a - bend / 2}C${a} ${M} ${a} ${B} ${a + bend / 2} ${B}H${b - bend / 2}C${b} ${B} ${b} ${M} ${b + bend / 2} ${M}H${w}`;
  useEffect(() => { const ro = new ResizeObserver(([e]) => setW(Math.max(280, e!.contentRect.width))); ro.observe(box.current!); return () => ro.disconnect(); }, []);
  const put = useCallback((px: number) => {
    const path = line.current!, long = path.getTotalLength(); let lo = 0, hi = long;
    for (let i = 0; i < 18; i++) { const mid = (lo + hi) / 2; if (path.getPointAtLength(mid).x < px) lo = mid; else hi = mid; }
    const p = path.getPointAtLength(lo); who.current!.style.transform = `translate(${p.x - 24}px, ${p.y - 80}px)`; lit.current!.style.strokeDasharray = `${lo} ${long}`;
  }, []);
  const target = x(at);
  useLayoutEffect(() => {
    const from = where.current || target, far = target - from, still = Math.abs(far) < 2 || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const rest = () => { where.current = target; put(target); setPose(at === 3 ? "cheer" : "stand"); };
    if (still) { rest(); return; }
    setLeft(far < 0); let raf = 0, start = 0; const time = 620 + Math.min(700, Math.abs(far) * 1.1);
    const tick = (t: number) => { start ||= t; const p = Math.min(1, (t - start) / time), e = p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2; where.current = from + far * e; put(where.current); setPose(Math.floor((t - start) / 110) % 2 ? "step" : "stand"); if (p < 1) raf = requestAnimationFrame(tick); else { setLeft(false); rest(); } };
    raf = requestAnimationFrame(tick); return () => cancelAnimationFrame(raf);
  }, [target, at, put]);
  return (
    <div className="jn-road" ref={box} aria-hidden="true" style={{ height: H }}>
      <svg width={w} height={H}>
        <path d={`M0 ${M}H${w}`} className="jn-main" /><path ref={line} d={way} className="jn-way" /><path ref={lit} d={way} className="jn-lit" />
        {[0, 1, 2, 3].map((n) => <rect key={n} x={x(n) - 8} y={(n === 1 || n === 2 ? B : M) - 8} width="16" height="16" rx="4" className="jn-stop" data-on={n <= at || undefined} onClick={() => go(n)} />)}
        <text x={x(0) + 18} y={M + 24}>main</text><text x={a + bend / 2 + 8} y={B - 12}>your branch</text>
      </svg>
      <div className="jn-who" ref={who}><Person pose={pose} left={left} />{at === 3 && pose === "cheer" && <i className="jn-pop">{Array.from({ length: 12 }, (_, i) => <b key={i} style={{ "--a": `${i * 30 - 90}deg`, "--d": `${34 + (i % 3) * 14}px` } as CSSProperties} />)}</i>}</div>
    </div>
  );
}

/* ----------------------------------------------------- the commands ---- */

/** A command you can point at. Each part says what it's for. */
function Cmd({ command }: { command: Command }) {
  const [on, setOn] = useState<number | null>(null);
  return (
    <div className="cmd" onPointerLeave={() => setOn(null)}>
      <code><i aria-hidden="true">$</i>{command.parts.map(([text, means], i) => <button key={text} type="button" data-on={on === i || undefined} onPointerEnter={() => setOn(i)} onFocus={() => setOn(i)} onBlur={() => setOn(null)} aria-label={`${text}: ${means}`}>{text}</button>)}</code>
      <p aria-live="polite">{on === null ? command.does : <><b>{command.parts[on]![0]}</b> {command.parts[on]![1]}</>}</p>
    </div>
  );
}

/* ------------------------------------------------- what you'd see ---- */

const issueIcon = <svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M8 9.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z" /><path d="M8 0a8 8 0 1 1 0 16A8 8 0 0 1 8 0ZM1.5 8a6.5 6.5 0 1 0 13 0 6.5 6.5 0 0 0-13 0Z" /></svg>;
const Code = ({ rows, hit, name, note }: { rows: Array<[number, string]>; hit: [number, number]; name: string; note: string }) => (
  <div className="jn-code"><header><i className="gh" aria-hidden="true" /><span>{name}</span><em>{note}</em></header>
    <pre>{rows.map(([n, t]) => <code key={n} data-hit={(n >= hit[0] && n <= hit[1]) || undefined}><b>{n}</b>{t || " "}{"\n"}</code>)}</pre></div>
);
const gone = TRAIL.fix.hunk.filter((l) => /^[+-]/.test(l) && !l.includes("# getuser"));

const STOPS: Array<{ title: string; says: ReactNode; href: string; go: string; see: ReactNode }> = [
  {
    title: "Pick an issue", href: "/issues", go: "Find one that's free",
    says: <>Most open issues aren't ready to fix. In 16 projects, {TAKEN} of {LOOKED} that looked free already had somebody's fix waiting. We leave those out.</>,
    see: <ul className="jn-issues">{WEEK.map((i, n) => <li key={i.n} data-out={i.why ? "" : undefined} style={{ "--i": n } as CSSProperties}>{issueIcon}<span>{i.title}</span><small>{i.why ?? "a bug, with steps to repeat it"}</small><em>#{i.n}</em></li>)}</ul>,
  },
  {
    title: "Understand the repo", href: "/ask", go: "Ask a repo",
    says: <>Ask in your own words. You get the sentence that answers, on its line. Here it read {ASKED.files} files, so you didn't have to.</>,
    see: <div className="jn-ask"><p>{ASKED.question}</p><Code rows={ASKED.lines} hit={ASKED.hit} name={ASKED.file} note={`line ${ASKED.hit[0]}`} /></div>,
  },
  {
    title: "Find the bug", href: "#issue", go: "Follow this one closely",
    says: <>{TRAIL.filesSearched} files became one to open first, with the reason. A username like <code>contoso\john_doe</code> has a slash in it, so this line fails.</>,
    see: <div className="jn-find"><Files /><Code rows={CODE.rows} hit={[CODE.line, CODE.line]} name={CODE.file} note={`line ${CODE.line}`} /></div>,
  },
  {
    title: "Ship the fix", href: "/first-contribution", go: "Try one yourself",
    says: <>A test that fails first, then a small change that makes it pass. This one was merged {Math.round((Date.parse(TRAIL.fix.mergedAt) - Date.parse(TRAIL.opened)) / 864e5)} days after the report.</>,
    see: <div className="jn-pr"><header><b>Merged</b><span>Pull request <a href={TRAIL.fix.url}>#{TRAIL.fix.pr}</a> fixes #{TRAIL.number}</span></header>
      <pre>{gone.map((l, i) => <code key={i} data-sign={l[0]}>{l[0]} {l.slice(13)}{"\n"}</code>)}</pre>
      <ul>{TRAIL.fix.changed.map((c) => <li key={c.path}><span>{c.path}</span><i>+{c.added}</i>{c.removed > 0 && <s>−{c.removed}</s>}</li>)}</ul></div>,
  },
];

/** Every file in the project, one square each. They go out as they're ruled out. */
function Files() {
  const n = TRAIL.filesSearched, pick = 247;
  return <div className="jn-files" aria-hidden="true"><div>{Array.from({ length: n }, (_, i) => <i key={i} data-hit={i === pick || undefined} style={{ "--d": `${((i * 7919) % 97) * 9}ms` } as CSSProperties} />)}</div><p>{n} files, 1 to open first</p></div>;
}

const HOLD = 7000;
/** The whole job, in the order you'd do it, told with one bug that really happened. */
export function Journey() {
  const root = useRef<HTMLElement>(null), [at, setAt] = useState(0), [auto, setAuto] = useState(false), [taken, setTaken] = useState(false), stop = STOPS[at]!;
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const io = new IntersectionObserver(([e]) => setAuto(e!.isIntersecting), { threshold: 0.5 }); io.observe(root.current!); return () => io.disconnect();
  }, []);
  // It walks by itself until you take over.
  useEffect(() => { if (!auto || taken || at === STOPS.length - 1) return; const id = window.setTimeout(() => setAt((n) => n + 1), HOLD); return () => window.clearTimeout(id); }, [auto, taken, at]);
  const go = useCallback((n: number) => { setTaken(true); setAt(n); }, []);
  return (
    <section id="journey" ref={root} aria-labelledby="lp-journey">
      <Band id="lp-journey" title={<>From your first issue<br />to your first merge.</>} lede="New to open source, or getting ready for Summer of Code? Follow one real bug in pytest, with the commands and what every word in them means." />
      <div className="in">
        <div className="win jn">
          <div className="jn-in">
            <Road at={at} go={go} />
            <div className="jn-tabs" role="tablist" aria-label="Steps" onKeyDown={(e) => { const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0; if (!d) return; const n = (at + d + 4) % 4; go(n); (e.currentTarget.children[n] as HTMLElement).focus(); }}>
              {STOPS.map((s, n) => <button key={s.title} type="button" role="tab" id={`jn-t${n}`} aria-controls="jn-p" aria-selected={n === at} tabIndex={n === at ? 0 : -1} onClick={() => go(n)}><span>{n + 1}</span>{s.title}</button>)}
            </div>
            <div className="jn-body" role="tabpanel" id="jn-p" aria-labelledby={`jn-t${at}`} key={at} onPointerEnter={() => setTaken(true)}>
              <div className="jn-say"><p>{stop.says}</p>{COMMANDS[at]!.map((c) => <Cmd key={c.does} command={c} />)}<a className="lp-btn lp-btn-line" href={stop.href}>{stop.go}</a></div>
              <div className="jn-see">{stop.see}</div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
