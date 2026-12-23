import { useEffect, useRef, useState } from "react";

const ROW = 24;
/** The commits on the way down: a section, and what you'd have done by then. */
const LOG: Array<[section: string, message: string]> = [
  ["journey", "ask the first question"], ["code", "check the evidence"], ["issue", "find the bug"], ["results", "run the tests"], ["agents", "bring your agent"], ["faq", "answer the review"],
];
type Shape = { h: number; at: Array<{ y: number; label: string }>; out: number; back: number };

/**
 * The margins of the page. On the left it is a file, so every line has a number
 * and the one you're reading lights up: click it for a link to that line. On the
 * right it is your branch: it leaves main at the first question, takes a commit
 * at every section, and merges at the end. Both are drawn once; scrolling moves
 * one mark and one dash offset.
 */
export function Spine() {
  const root = useRef<HTMLDivElement>(null), here = useRef<HTMLAnchorElement>(null), done = useRef<SVGPathElement>(null), nodes = useRef<Array<SVGGElement | null>>([]);
  const [shape, setShape] = useState<Shape | null>(null);

  useEffect(() => {
    const main = root.current!.parentElement!;
    const measure = () => {
      const top = main.getBoundingClientRect().top, y = (id: string) => { const el = document.getElementById(id); return el ? el.getBoundingClientRect().top - top : 0; };
      const end = document.getElementById("end");
      const at = LOG.map(([id, label]) => ({ y: y(id) + 118, label })), back = end ? end.getBoundingClientRect().top - top + 120 : main.offsetHeight - 200;
      setShape((was) => (was && was.h === main.offsetHeight && was.at[0]!.y === at[0]!.y ? was : { h: main.offsetHeight, at, out: at[0]!.y - 200, back }));
    };
    const ro = new ResizeObserver(measure); ro.observe(main); measure();
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!shape) return;
    const main = root.current!.parentElement!, path = done.current!, long = path.getTotalLength();
    path.style.strokeDasharray = `${long}`;
    let raf = 0;
    const move = () => {
      raf = 0; const read = window.innerHeight * 0.42 - main.getBoundingClientRect().top, line = Math.max(1, Math.min(Math.floor(shape.h / ROW), Math.floor(read / ROW) + 1));
      const el = here.current!; el.style.transform = `translateY(${(line - 1) * ROW}px)`; el.textContent = String(line); el.href = `#L${line}`;
      path.style.strokeDashoffset = `${long * (1 - Math.max(0, Math.min(1, (read - shape.out) / (shape.back - shape.out))))}`;
      nodes.current.forEach((n, i) => n?.toggleAttribute("data-on", read > (shape.at[i]?.y ?? shape.back)));
    };
    const on = () => { if (!raf) raf = requestAnimationFrame(move); };
    move(); window.addEventListener("scroll", on, { passive: true });
    const jump = /^#L(\d+)$/.exec(window.location.hash); if (jump) window.scrollTo(0, main.offsetTop + Number(jump[1]) * ROW - window.innerHeight * 0.42);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("scroll", on); };
  }, [shape]);

  const A = 14, B = 46, turn = 44;
  const branch = shape ? `M${A} ${shape.out}C${A} ${shape.out + turn} ${B} ${shape.out} ${B} ${shape.out + turn}V${shape.back - turn}C${B} ${shape.back} ${A} ${shape.back - turn} ${A} ${shape.back}` : "";
  return (
    <div ref={root} className="spine">
      <pre className="gut" aria-hidden="true">{shape ? Array.from({ length: Math.floor(shape.h / ROW) }, (_, i) => i + 1).join("\n") : ""}</pre>
      <a ref={here} className="gut-at" href="#L1" aria-label="Link to this line of the page" />
      {shape && (
        <svg className="tree" height={shape.h} width={260} aria-hidden="true">
          <path d={`M${A} 0V${shape.h}`} className="tree-main" />
          <path d={branch} className="tree-way" />
          <path ref={done} d={branch} className="tree-done" />
          {[...shape.at, { y: shape.back, label: "merged into main" }].map((c, i) => {
            const x = c.y === shape.back ? A : B;
            return <g key={c.label} ref={(el) => { nodes.current[i] = el; }} className="tree-c"><rect x={x - 7} y={c.y - 7} width={14} height={14} rx={3} /><text x={x === A ? A + 20 : B + 18} y={c.y + 5}>{c.label}</text></g>;
          })}
        </svg>
      )}
    </div>
  );
}

/** Which section is being read, for the nav's brackets. */
export function useReading(ids: string[]) {
  const [at, setAt] = useState<string | null>(null), key = ids.join();
  useEffect(() => {
    const els = key.split(",").map((id) => document.getElementById(id)).filter((e): e is HTMLElement => !!e);
    const io = new IntersectionObserver(() => { const y = window.innerHeight * 0.42; setAt([...els].reverse().find((e) => { const b = e.getBoundingClientRect(); return b.top <= y && b.bottom > y; })?.id ?? null); }, { rootMargin: "-42% 0px -57% 0px" });
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, [key]);
  return at;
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
