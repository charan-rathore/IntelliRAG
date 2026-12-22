import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * How it works, as the system itself. Pick what happens (the answer is there,
 * it isn't, the model is down) and watch the question take that route. The
 * stages are the real ones, in order (docs/diagram/how-it-fits.html has the
 * full diagram); the bars are schematic.
 */
const CASES = [
  { id: "yes", label: "The answer is in there", q: "clear() should reject pending tasks?", end: "answer", say: "Two lines clear the gate. The model may use those, and nothing else." },
  { id: "no", label: "It isn't", q: "Support deno", end: "no", say: "Nothing clears the gate, so it stops here. No model is called, so nothing can be made up." },
  { id: "down", label: "The AI model is down", q: "clear() should reject pending tasks?", end: "quote", say: "The evidence was settled before the model ran. So you still get the lines, quoted." },
] as const;
type Case = (typeof CASES)[number];

const BARS = { yes: [0.95, 0.84, 0.4, 0.32, 0.2], no: [0.42, 0.36, 0.3, 0.24, 0.16], down: [0.95, 0.84, 0.4, 0.32, 0.2] };
/** Which stage each step of the walk lights. */
const WALK: Record<Case["id"], number> = { yes: 5, no: 3, down: 4 };

function Box({ x, y = 60, w = 170, h = 210, n, title, sub, on, bad, children }: { x: number; y?: number; w?: number; h?: number; n?: number; title: string; sub: string; on: boolean; bad?: boolean; children?: ReactNode }) {
  return (
    <g className="pl-box" data-on={on || undefined} data-bad={bad || undefined} transform={`translate(${x} ${y})`}>
      <rect width={w} height={h} rx={14} />
      {n && <><circle cx={26} cy={28} r={12} /><text className="pl-n" x={26} y={33}>{n}</text></>}
      <text className="pl-t" x={n ? 46 : 18} y={34}>{title}</text>
      <text className="pl-s" x={18} y={h - 16}>{sub}</text>
      {children}
    </g>
  );
}

export function Pipeline() {
  const [c, setC] = useState<Case>(CASES[0]);
  const [at, setAt] = useState(5);
  const [auto, setAuto] = useState(true);
  const root = useRef<HTMLElement>(null);
  const seen = useRef(false);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setAt(WALK[c.id]); setAuto(false); return; }
    const io = new IntersectionObserver(([e]) => { seen.current = !!e?.isIntersecting; }, { threshold: 0.3 });
    io.observe(root.current!);
    return () => io.disconnect();
  }, [c.id]);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const done = at >= WALK[c.id];
    const id = window.setInterval(() => {
      if (!seen.current) return;
      if (!done) setAt((n) => n + 1);
      else if (auto) { setC(CASES[(CASES.indexOf(c) + 1) % CASES.length]!); setAt(0); }
    }, done ? 4200 : 620);
    return () => window.clearInterval(id);
  }, [at, c, auto]);

  // On a phone the diagram is wider than the screen, so it follows the question.
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = strip.current!, room = el.scrollWidth - el.clientWidth;
    if (room > 0) el.scrollTo({ left: Math.min(room, Math.max(0, (at - 0.5) * 0.17 * el.scrollWidth)), behavior: "smooth" });
  }, [at]);

  const bars = BARS[c.id], on = (i: number) => at >= i;
  const wire = (d: string, live: boolean, bad = false) => <path className="pl-wire" data-on={live || undefined} data-bad={bad || undefined} d={d} />;
  return (
    <section ref={root} id="run" className="lp-section" aria-labelledby="lp-run">
      <div className="lp-head">
        <h2 id="lp-run" className="lp-h2">The evidence comes first. <em>Then the AI.</em></h2>
        <p className="lp-sub">Most tools let the model write, then attach sources. This one decides what it can prove before a model sees anything.</p>
      </div>
      <div className="pl">
        <div className="pl-tabs" role="tablist" aria-label="What happens when">
          {CASES.map((k) => (
            <button key={k.id} type="button" role="tab" aria-selected={k.id === c.id} onClick={() => { setAuto(false); setC(k); setAt(0); }}>{k.label}</button>
          ))}
        </div>
        <div ref={strip} className="pl-scroll">
          <svg viewBox="0 0 1180 470" role="img" aria-label={`${c.q} Search, rank, gate. ${c.say}`}>
            {wire("M168 165H206", on(1))}{wire("M376 165H406", on(2))}{wire("M576 165H606", on(3))}
            {wire("M776 165H806", on(4) && c.id !== "no", c.id === "down")}{wire("M976 165H1006", on(5) && c.id === "yes")}
            {wire("M691 270V338", c.id === "no" && on(3), true)}{wire("M891 270V338", c.id === "down" && on(4), true)}
            <Box x={0} w={168} title="You ask" sub="or your coding agent" on={on(0)}>
              <foreignObject x={16} y={62} width={138} height={90}><p className="pl-q">{c.q}</p></foreignObject>
            </Box>
            <Box x={208} n={1} title="Search" sub="every passage" on={on(1)}>
              {Array.from({ length: 24 }, (_, i) => <rect key={i} className="pl-cell" data-hot={(on(1) && (c.id === "no" ? [4, 13, 19] : [6, 7, 14, 21]).includes(i)) || undefined} x={18 + (i % 6) * 23} y={62 + Math.floor(i / 6) * 25} width={17} height={18} rx={3} />)}
            </Box>
            <Box x={408} n={2} title="Rank" sub="best evidence first" on={on(2)}>
              {bars.map((b, i) => <rect key={i} className="pl-bar" data-hot={(b > 0.6) || undefined} x={18} y={62 + i * 22} width={on(2) ? b * 134 : 4} height={13} rx={3} style={{ transitionDelay: `${i * 50}ms` }} />)}
            </Box>
            <Box x={608} n={3} title="Gate" sub="is it enough?" on={on(3)} bad={c.id === "no" && on(3)}>
              {bars.map((b, i) => <rect key={i} className="pl-bar" data-hot={(b > 0.6 && on(3)) || undefined} data-cut={(b <= 0.6 && on(3)) || undefined} x={18} y={62 + i * 22} width={on(2) ? b * 134 : 4} height={13} rx={3} />)}
              <line className="pl-gate" x1={100} x2={100} y1={54} y2={172} />
            </Box>
            <Box x={808} n={4} title="Write" sub={c.id === "down" ? "model is down" : "from those lines only"} on={on(4) && c.id === "yes"} bad={c.id === "down" && on(4)}>
              {[120, 92, 132, 70].map((w, i) => <rect key={i} className="pl-bar" x={18} y={66 + i * 26} width={on(4) && c.id === "yes" ? w : 4} height={8} rx={3} style={{ transitionDelay: `${i * 90}ms` }} />)}
            </Box>
            <Box x={1008} w={172} n={5} title="Answer" sub="every line cited" on={on(5) && c.id === "yes"}>
              <foreignObject x={16} y={58} width={144} height={60}><p className="pl-a" data-show={(on(5) && c.id === "yes") || undefined}>They never settle.</p></foreignObject>
              {[118, 134, 96].map((w, i) => <rect key={i} className={i === 1 ? "pl-bar" : "pl-bar pl-dim"} data-hot={(i === 1 && on(5) && c.id === "yes") || undefined} x={18} y={116 + i * 18} width={w} height={10} rx={3} />)}
            </Box>
            <Box x={576} y={340} w={230} h={112} title="A plain no" sub="no model is called" on={false} bad={c.id === "no" && on(3)}>
              <text className="pl-say" x={18} y={64}>“It never mentions deno.”</text>
            </Box>
            <Box x={826} y={340} w={230} h={112} title="The lines, quoted" sub="still cited" on={false} bad={c.id === "down" && on(4)}>
              {[186, 132].map((w, i) => <rect key={i} className="pl-bar" data-hot={(c.id === "down" && on(4)) || undefined} x={18} y={50 + i * 18} width={w} height={11} rx={3} />)}
            </Box>
          </svg>
        </div>
        <p className="pl-cap" aria-live="polite">{c.say}</p>
      </div>
    </section>
  );
}
