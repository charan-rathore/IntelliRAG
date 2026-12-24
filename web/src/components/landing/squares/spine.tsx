import { useEffect, useRef, useState } from "react";
import { YEAR } from "../year-data";
import { Cells, type Scene } from "./cells";

/** The page as a branch: it leaves main, takes a commit at every section, and merges at the end. */
const LOG: Array<[id: string, label: string]> = [["journey", "What it does"], ["compare", "Compared"], ["more", "Inside"], ["end", "Merge"]];
const ROW = 46, A = 38, B = 20;
const y = (i: number) => 28 + (i + 1) * ROW;
const LAST = LOG.length - 1;
const WAY = `M${A} 6C${A} 34 ${B} 30 ${B} ${y(0) - 8}V${y(LAST - 1) + 8}C${B} ${y(LAST) - 22} ${A} ${y(LAST) - 26} ${A} ${y(LAST)}`;

/** This project's own commits, a day to a square, filling in as the page is read. */
const WEEKS = Math.ceil(YEAR.days.length / 7), SQ = 13;
const year = (read: { current: number }): Scene => (s, t) => {
  const upTo = read.current * WEEKS;
  for (let r = 0; r < s.rows; r++) for (let c = 0; c < s.cols; c++) {
    const n = YEAR.days[r * 7 + c];
    if (n === undefined) { s.set(c, r, -1); continue; }
    s.set(c, r, r > upTo || !n ? 0 : r > upTo - 1 ? 3.4 + Math.sin(t * 3 + c) : n > 12 ? 4 : n > 6 ? 3 : n > 2 ? 2 : 1);
  }
};

/** The margins: where you are on the left, how this was built on the right. */
export function Spine() {
  const root = useRef<HTMLDivElement>(null), done = useRef<SVGPathElement>(null), read = useRef(0), scene = useRef(year(read));
  const [on, setOn] = useState(-1);
  useEffect(() => {
    const main = root.current!.parentElement!, path = done.current!, long = path.getTotalLength();
    path.style.strokeDasharray = `${long}`;
    const stops = [long * 0.04, ...LOG.map((_, i) => long * (0.04 + (0.96 * (i + 1)) / LOG.length))];
    let raf = 0;
    const move = () => {
      raf = 0;
      const box = main.getBoundingClientRect(), line = window.innerHeight * 0.45;
      const tops = [box.top, ...LOG.map(([id]) => document.getElementById(id)?.getBoundingClientRect().top ?? Infinity)];
      let i = 0; while (i < tops.length - 1 && tops[i + 1]! <= line) i++;
      const span = (tops[i + 1] ?? box.bottom) - tops[i]!, part = Math.max(0, Math.min(1, (line - tops[i]!) / span)), bottom = box.bottom <= window.innerHeight + 40;
      read.current = bottom ? 1 : Math.max(0, Math.min(1, (line - box.top) / box.height));
      path.style.strokeDashoffset = `${long - (bottom ? long : stops[i]! + ((stops[i + 1] ?? long) - stops[i]!) * part)}`;
      setOn(bottom ? LAST : i - 1); root.current!.toggleAttribute("data-past", tops[1]! < window.innerHeight * 0.75);
    };
    const go = () => { if (!raf) raf = requestAnimationFrame(move); };
    move(); window.addEventListener("scroll", go, { passive: true }); window.addEventListener("resize", go);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("scroll", go); window.removeEventListener("resize", go); };
  }, []);
  return (
    <div ref={root} className="spine">
      <div className="mg mg-l">
        <nav className="log" aria-label="On this page" style={{ height: y(LAST) + 24 }}>
          <svg width={44} height={y(LAST) + 24} aria-hidden="true"><path d={`M${A} 0V${y(LAST) + 24}`} /><path d={WAY} /><path ref={done} d={WAY} className="log-done" /></svg>
          {LOG.map(([id, label], i) => <a key={id} href={`#${id}`} style={{ top: y(i) - 16, ["--x" as string]: `${i === LAST ? A : B}px` }} data-done={i <= on || undefined} aria-current={i === on ? "location" : undefined}><span>{label}</span><i aria-hidden="true" /></a>)}
        </nav>
      </div>
      <div className="mg mg-r"><a className="year" href="https://github.com/charan-rathore/IntelliRAG/commits/main" style={{ ["--weeks" as string]: WEEKS }}>
        <Cells scene={scene.current} size={SQ} still={0} />
        <span><b>{YEAR.commits}</b> commits since {YEAR.since}</span>
      </a></div>
    </div>
  );
}

/** The logo's brackets, closing around whichever item is chosen. Goes inside a positioned row whose items carry data-on. */
export function Brackets({ watch }: { watch: unknown }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current!, row = el.parentElement!;
    const fit = () => { const on = row.querySelector<HTMLElement>("[data-on]"); el.toggleAttribute("data-show", !!on); if (on) { el.style.transform = `translateX(${on.offsetLeft}px)`; el.style.width = `${on.offsetWidth}px`; } };
    fit(); const ro = new ResizeObserver(fit); ro.observe(row); void document.fonts?.ready.then(fit);
    return () => ro.disconnect();
  }, [watch]);
  return <i ref={ref} className="brk" aria-hidden="true" />;
}
