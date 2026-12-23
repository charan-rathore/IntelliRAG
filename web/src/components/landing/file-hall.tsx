import { useEffect, useRef } from "react";
import type { AskStage } from "./hero";

/** One colour per kind of thing, like highlighter pens: green is docs, blue is code, coral is an issue or a no, yellow is the answer. */
const INK = { prose: "#8d97b3", dim: "#4f5a78", docs: "#62d69b", code: "#6ea0ff", str: "#9fd8c0", issue: "#ff7d63", call: "#c3d4ff", hit: "#f7e15a", fg: "#dfe4f2" };
const W = 760, ROW = 23, SIZE = 13.5, SPAN = 64, TALL = 1180, LOOP = SPAN * ROW;
type Bit = [text: string, colour: string];
type Row = { n: string; bits: Bit[]; hit?: boolean; bar?: string };

const KEY = /\b(?:import|from|export|default|const|let|var|function|return|await|async|new|if|else|for|of|try|catch|throw|class|true|false|null|undefined)\b/;
/** Enough of a highlighter to read as an editor: keywords, strings, comments, calls. */
const code = (s: string): Bit[] => (s.match(/\/\/.*|"[^"]*"|'[^']*'|`[^`]*`|[A-Za-z_$][\w$]*|\s+|[^\sA-Za-z_$"'`]/g) ?? []).map((t, i, all) =>
  [t, /^\/\//.test(t) ? INK.dim : /^["'`]/.test(t) ? INK.str : KEY.test(t) ? INK.code : all[i + 1] === "(" ? INK.call : /\w/.test(t) ? INK.fg : INK.dim]);
const prose = (s: string): Bit[] => /^#{1,6} /.test(s) ? [[s, INK.docs]]
  : (s.match(/`[^`]+`|\[[^\]]+\]\([^)]*\)|[^`[]+|[`[]/g) ?? []).map((t) => [t.replace(/\]\([^)]*\)/, "]"), t[0] === "`" && t.length > 1 ? INK.str : t[0] === "[" && t.length > 1 ? INK.code : INK.prose]);

/** The file you're asking, centred on `at`. */
function fileRows(text: string, at: number, hits: number[]): Row[] {
  const lines = text.split("\n"), first = Math.max(0, Math.min(lines.length - SPAN, at - SPAN / 2)), fenced = new Set<number>();
  let open = false;
  lines.forEach((l, i) => { if (/^\s*(?:```|~~~)/.test(l)) { open = !open; fenced.add(i); } else if (open) fenced.add(i); });
  return Array.from({ length: SPAN }, (_, i) => {
    const k = first + i, l = lines[k] ?? "";
    return { n: String(k + 1), bits: fenced.has(k) ? code(l) : prose(l), hit: hits.includes(k + 1) };
  });
}
/** What else it knows: the code in that file, and what strangers asked about it. */
function otherRows(text: string, asked: Array<{ n: number; title: string }>): Row[] {
  const src = [...text.matchAll(/```(?:js|ts|javascript|typescript)\n([\s\S]*?)```/g)].flatMap((m) => [...m[1]!.split("\n"), ""]);
  const rows: Row[] = [{ n: "", bits: [], bar: "examples.ts" }, ...src.slice(0, Math.max(30, 57 - asked.length * 2)).map((l, i) => ({ n: String(i + 1), bits: code(l) })), { n: "", bits: [] }, { n: "", bits: [], bar: "issues" }];
  for (const a of asked) {
    rows.push({ n: "", bits: [["● ", INK.issue], [`#${a.n} `, INK.dim], [a.title, INK.fg]] }, { n: "", bits: [] });
  }
  while (rows.length < SPAN) rows.push({ n: "", bits: [] });
  return rows.slice(0, SPAN);
}

function paint(cv: HTMLCanvasElement, rows: Row[], name: string) {
  const d = 1.75, ctx = cv.getContext("2d");
  if (!ctx) return;
  cv.width = W * d; cv.height = (LOOP + TALL) * d; ctx.scale(d, d);
  ctx.font = `${SIZE}px "Geist Mono", ui-monospace, monospace`; ctx.textBaseline = "middle";
  for (let r = 0; r < (LOOP + TALL) / ROW; r++) {
    const row = rows[r % rows.length]!, y = r * ROW + ROW / 2, bar = row.bar ?? (r % SPAN === 0 ? name : null);
    if (bar) {
      ctx.fillStyle = "#121828"; ctx.fillRect(0, y - ROW / 2, W, ROW); ctx.fillStyle = bar === "issues" ? INK.issue : bar.endsWith("ts") ? INK.code : INK.docs;
      ctx.fillRect(0, y + ROW / 2 - 2, 190, 2); ctx.fillStyle = INK.fg; ctx.fillText(bar, 20, y); continue;
    }
    if (row.hit) { ctx.fillStyle = "rgba(247,225,90,0.2)"; ctx.fillRect(0, y - ROW / 2, W, ROW); ctx.fillStyle = INK.hit; ctx.fillRect(0, y - ROW / 2, 4, ROW); }
    ctx.fillStyle = row.hit ? INK.hit : "#38425e"; ctx.textAlign = "right"; ctx.fillText(row.n, 46, y); ctx.textAlign = "left";
    let x = 66;
    for (const [t, colour] of row.bits) { if (x > W) break; ctx.fillStyle = row.hit ? INK.hit : colour; ctx.fillText(t, x, y); x += ctx.measureText(t).width; }
  }
}

/**
 * The page's background is the product: you stand between two walls of the repo
 * you're asking, its file on the left, its code and its issues on the right.
 * They drift, race while it reads, and stop on the line that answers, which
 * lights up. The walls stand back while you read the page and close in again at
 * the end. Decorative to a screen reader; the same line is in the panel, as text.
 *
 * Two canvases painted once per question and moved by the compositor.
 */
export function FileHall({ text, name, hits, stage, asked }: { text: string | null; name: string; hits: number[]; stage: AskStage; asked: Array<{ n: number; title: string }> }) {
  const root = useRef<HTMLDivElement>(null), left = useRef<HTMLCanvasElement>(null), right = useRef<HTMLCanvasElement>(null);
  const live = useRef({ stage, row: -1 });
  const key = hits.join(), last = useRef(40);
  useEffect(() => {
    if (!text) return;
    const on = key ? key.split(",").map(Number) : [];
    if (on.length) last.current = on[0]!;
    const draw = () => {
      const rows = fileRows(text, last.current, stage === "found" ? on : []);
      paint(left.current!, rows, name);
      live.current = { stage, row: rows.findIndex((r) => r.hit) };
    };
    draw();
    void document.fonts?.load('13px "Geist Mono"').then(draw);
  }, [text, name, key, stage]);
  const names = asked.map((a) => a.title).join("|");
  useEffect(() => { if (text) paint(right.current!, otherRows(text, asked), "examples.ts"); }, [text, names]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const el = root.current!, still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0, was = 0, l = 0, r = 400, speed = 14, px = 0, py = 0, tx = 0, ty = 0, open = 1;
    const wrap = (v: number) => ((v % LOOP) + LOOP) % LOOP;
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - was) / 1000); was = now;
      const { stage: st, row } = live.current, vh = window.innerHeight, y = window.scrollY, end = document.documentElement.scrollHeight - vh;
      const want = Math.max(0, 1 - y / (vh * 0.75), 1 - (end - y) / (vh * 0.6));
      open += (Math.min(1, want) - open) * (still ? 1 : 0.12);
      speed += ((st === "reading" ? 1500 : 14) - speed) * (st === "reading" ? 0.1 : 0.06);
      if (st === "found" && row >= 0 && open > 0.4) {
        // Stop with the answering line level with the answer.
        const to = wrap(row * ROW - TALL * 0.52); let gap = to - wrap(l); if (gap > LOOP / 2) gap -= LOOP; if (gap < -LOOP / 2) gap += LOOP;
        l += still ? gap : gap * Math.min(1, dt * 4.2);
      } else if (!still) l += speed * dt;
      if (!still) r -= speed * dt * 0.8;
      px += (tx - px) * 0.06; py += (ty - py) * 0.06;
      el.style.setProperty("--open", open.toFixed(3)); el.style.setProperty("--px", px.toFixed(3)); el.style.setProperty("--py", py.toFixed(3));
      left.current!.style.transform = `translate3d(0,${-wrap(l + y * 0.35).toFixed(1)}px,0)`; right.current!.style.transform = `translate3d(0,${-wrap(r + y * 0.35).toFixed(1)}px,0)`;
      raf = requestAnimationFrame(tick);
    };
    const move = (e: PointerEvent) => { tx = e.clientX / window.innerWidth - 0.5; ty = e.clientY / window.innerHeight - 0.5; };
    if (!still) window.addEventListener("pointermove", move, { passive: true });
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("pointermove", move); };
  }, []);
  return (
    <div ref={root} className="fh" aria-hidden="true">
      <div className="fh-hall">
        <div className="fh-wall fh-l"><canvas ref={left} /></div>
        <div className="fh-wall fh-r"><canvas ref={right} /></div>
      </div>
    </div>
  );
}
