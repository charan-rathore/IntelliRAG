import { useEffect, useRef } from "react";

/**
 * The page is a branch. Its left edge is main, its right edge is GitHub, and
 * the tool in the middle sits on a branch between the two. Every line is
 * measured from the page itself, so it starts and ends on something. The lines
 * hold still. Light moves when the reader does something, and goes where the
 * work goes: a push to the right edge, a pull back from it, a merge into the
 * left. A mistake sets off, turns red and comes back.
 */
export type Tale = "ask" | "check" | "git" | "practice" | "issues" | "first" | "review";
export type Happening = "commit" | "push" | "pull" | "merge" | "error" | "pass" | "again";
const HEARD = "ir:happening";
/** Tell the page that something just happened. */
export const happen = (kind: Happening) => window.dispatchEvent(new CustomEvent(HEARD, { detail: kind }));

type Pt = [x: number, y: number];
const NS = "http://www.w3.org/2000/svg", OUT = "cubic-bezier(0.22, 1, 0.36, 1)", GLIDE = "cubic-bezier(0.45, 0, 0.2, 1)", MAIN = "#2ea043", HUB = "#8b9a91";
const el = <T extends SVGElement = SVGElement>(name: string, at: Record<string, string | number>, to: Element) => { const e = document.createElementNS(NS, name) as unknown as T; for (const [k, v] of Object.entries(at)) e.setAttribute(k, String(v)); to.append(e); return e; };
/** Somebody else's branch: down the margin, then one long bend into the edge of the page. */
const lane = (x: number, from: number, to: number, edge: number) => { const bend = Math.abs(edge - x) * 1.1 + 40; return `M${x} ${from}V${to - bend}C${x} ${to - bend * 0.4} ${edge} ${to - bend * 0.6} ${edge} ${to}`; };

export function Branch({ tale }: { tale: Tale }) {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const svg = ref.current!, page = svg.parentElement!, main = page.querySelector("main")!, calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let was = "", first = true, saved = 0, turn = 0, lanes: Array<{ path: SVGPathElement; y: number }> = [], trunk: SVGGElement | null = null, light: SVGGElement | null = null;
    let way: { home: SVGPathElement; out: SVGPathElement } | null = null, spot: { hub: Pt; main: Pt; side: Pt } | null = null;

    const draw = () => {
      const p = page.getBoundingClientRect(), m = main.getBoundingClientRect(), stages = [...main.querySelectorAll("[data-stage]")].map((e) => e.getBoundingClientRect()).filter((b) => b.width).sort((a, b) => a.left - b.left), a = stages[0], z = stages.at(-1); if (!m.width || !a || !z) return;
      const px = (n: number) => Math.round(n) + 0.5, L = px(m.left - p.left), R = px(m.right - p.left) - 1, top = px(m.top - p.top), foot = px(m.bottom - p.top), room = m.left - p.left, x0 = px(a.left - p.left), x1 = px(z.right - p.left) - 1;
      const inY = px(a.top - p.top) + 30, outY = Math.max(inY + 20, Math.min(px(a.bottom - p.top) - 24, inY + 620)), hubY = px(z.top - p.top) + 30, key = [L, R, top, foot, x0, x1, inY, outY, hubY].join(); if (key === was) return; was = key;
      svg.setAttribute("width", String(p.width)); svg.setAttribute("height", String(foot + 1)); svg.replaceChildren(); lanes = []; const kept = saved; saved = 0;
      const defs = el("defs", {}, svg), ink = (id: string, y0: number, y1: number, stops: Array<[at: number, color: string, alpha: number]>) => { const g = el("linearGradient", { id, gradientUnits: "userSpaceOnUse", x1: 0, y1: y0, x2: 0, y2: y1 }, defs); for (const [o, c, v] of stops) el("stop", { offset: Math.max(0, Math.min(1, o)), "stop-color": c, "stop-opacity": v }, g); return `url(#${id})`; };

      // Everyone else's work, nested so that no two lines ever cross.
      const pitch = 17, n = Math.min(8, Math.floor((room - 14) / pitch)), others = el("g", { class: "br-others" }, svg), every = Math.max(780, n * 52 + 460), long = outY - inY > n * 46 + 70, starts = [long ? inY + 40 : outY + 92, hubY + 120];
      for (let block = 0; starts[0]! + block * every < foot; block++) for (let side = 0; side < 2; side++) for (let i = 0; i < n; i++) {
        const edge = side ? R : L, x = edge + (side ? 1 : -1) * (i + 1) * pitch, y = starts[side]! + block * every, end = px(y + i * 46), from = Math.max(0, y - 480 + i * 30); if (end + 24 > foot) continue;
        const path = el<SVGPathElement>("path", { d: lane(x, from, end, edge), stroke: ink(`br${side}-${block}-${i}`, from, end, [[0, MAIN, 0], [0.6, MAIN, 0.34], [1, MAIN, 0.8]]) }, others);
        const k = i + block * n + side * 3; el("circle", { cx: edge, cy: end, r: tale === "issues" ? 3.5 : 2.5, class: `br-end${tale === "check" && k % 4 === 2 ? " bad" : tale === "issues" ? (k % 3 ? " open" : " taken") : ""}` }, others); lanes.push({ path, y: end });
      }

      // The page's own two edges, and the branch the tool sits on.
      const g = (trunk = el<SVGGElement>("g", { class: "br-trunk" }, svg)), r = Math.max(2, Math.min(14, (x0 - L) / 2)), mine = px(L + (x0 - L) / 2), tall = foot - top, near = (y: number) => (y - top) / tall;
      const turnIn = (from: Pt, to: Pt) => { const h = Math.sign(to[0] - from[0]), v = Math.sign(to[1] - from[1]); return `M${from[0]} ${from[1]}H${to[0] - h * r}Q${to[0]} ${from[1]} ${to[0]} ${from[1] + v * r}V${to[1]}`; };
      const edgeInk = (id: string, c: string, v: number) => ink(id, top, foot, [[0, c, 0], [near(top + 110), c, v], [near(outY + 160), c, v * 0.8], [1, c, 0.12]]);
      el("path", { d: `M${L} ${top}V${foot}`, stroke: edgeInk("br-main", MAIN, 1) }, g); el("path", { d: `M${R} ${top}V${foot}`, stroke: edgeInk("br-hub", HUB, 0.6) }, g);
      const leave: Pt = [L, inY - 44], land: Pt = [L, outY + 44], hub: Pt = [R, hubY - 44];
      // Out of main, down beside the tool, and back into main.
      const S = (from: Pt, to: Pt) => { const h = (to[1] - from[1]) * 0.55; return `C${from[0]} ${from[1] + h} ${to[0]} ${to[1] - h} ${to[0]} ${to[1]}`; }, rest = `V${outY}${S([mine, outY], land)}`;
      el("path", { d: `M${leave[0]} ${leave[1]}${S(leave, [mine, inY])}${rest}`, stroke: MAIN, class: "br-mine" }, g); el("path", { d: `M${mine} ${inY}H${x0}`, stroke: MAIN, class: "br-mine" }, g);
      way = { home: el<SVGPathElement>("path", { d: `M${mine} ${inY}${rest}`, stroke: MAIN, class: "br-mine" }, g), out: el<SVGPathElement>("path", { d: turnIn([x1, hubY], hub), stroke: HUB }, g) };
      el("circle", { cx: mine, cy: inY, r: x0 - L > 24 ? 3 : 2.5, class: "br-dot on" }, g);
      for (const [[x, y], c] of [[leave, "on"], [land, "off"], [hub, "hub"]] as Array<[Pt, string]>) el("circle", { cx: x, cy: y, r: x0 - L > 24 ? 4.5 : 3, class: `br-dot ${c}` }, g);
      spot = { hub, main: land, side: [mine, inY] }; light = el<SVGGElement>("g", { class: "br-light" }, svg); for (let i = 0; i < kept; i++) save(true);
      if (first && !calm) { first = false; [...others.querySelectorAll("path"), ...g.querySelectorAll("path")].forEach((path, i) => { const l = path.getTotalLength(); path.animate([{ strokeDasharray: `${l}`, strokeDashoffset: l }, { strokeDasharray: `${l}`, strokeDashoffset: 0 }], { duration: 1000, delay: Math.min(450, i * 24), easing: OUT, fill: "backwards" }); }); }
    };

    /** A light that runs along a line and is gone. */
    const run = (path: SVGPathElement, ms: number, how: "there" | "back" | "refused", tone = "") => {
      if (!light) return Promise.resolve();
      const long = path.getTotalLength(), tail = Math.min(96, long * 0.5), ray = el<SVGPathElement>("path", { d: path.getAttribute("d")!, class: `br-run ${tone}` }, light), start = tail, done = -long; ray.style.strokeDasharray = `${tail} ${long * 2}`;
      return ray.animate((how === "there" ? [start, done] : how === "back" ? [done, start] : [start, tail - long * 0.42 - tail, start]).map((strokeDashoffset) => ({ strokeDashoffset })), { duration: ms, easing: GLIDE, fill: "both" }).finished.then(() => ray.remove(), () => undefined);
    };
    const ring = ([cx, cy]: Pt, tone = "") => { if (!light) return; const c = el("circle", { cx, cy, r: 4, class: `br-ring ${tone}` }, light); void c.animate([{ r: "4px", opacity: 1 }, { r: "22px", opacity: 0 }], { duration: 800, easing: OUT, fill: "both" }).finished.then(() => c.remove(), () => undefined); };
    const wash = (name: string) => { const t = trunk; t?.classList.add(name); window.setTimeout(() => t?.classList.remove(name), 700); };
    /** A commit stays: one more dot down the branch, until the lesson starts again. */
    const save = (quiet = false) => { if (!spot || !trunk) return; const [cx, y] = spot.side, cy = y + 26 + saved++ * 24, c = el("circle", { cx, cy, r: 4.5, class: "br-dot on br-saved" }, trunk); if (!calm && !quiet) { c.animate([{ r: "0px" }, { r: "6.5px", offset: 0.6 }, { r: "4.5px" }], { duration: 420, easing: OUT }); ring([cx, cy]); } };

    const hear = (e: Event) => {
      const kind = (e as CustomEvent<Happening>).detail; if (!way || !spot) return; const { home, out } = way, at = spot;
      if (kind === "again") { svg.querySelectorAll(".br-saved").forEach((c) => c.remove()); saved = 0; }
      else if (kind === "commit") save();
      else if (calm) wash(kind === "error" ? "is-bad" : "is-lit");
      else if (kind === "push") void run(out, 620, "there").then(() => ring(at.hub, "hub"));
      else if (kind === "pull") { ring(at.hub, "hub"); void run(out, 620, "back").then(() => wash("is-lit")); }
      else if (kind === "error") { wash("is-bad"); void run(home, 760, "refused", "bad"); }
      else void run(home, 620, "there").then(() => { ring(at.main); wash("is-lit"); });
    };
    // Now and then, one at a time, somebody else's work lands.
    const other = () => { if (document.hidden) return; const top = page.getBoundingClientRect().top, seen = lanes.filter((l) => l.y + top > 80 && l.y + top < window.innerHeight); if (seen.length) { turn = (turn + 5) % seen.length; void run(seen[turn]!.path, 2600, "there", "soft"); } };
    draw(); const timer = calm ? 0 : window.setInterval(other, 4200), grow = new ResizeObserver(draw); grow.observe(page); grow.observe(main); main.querySelectorAll("[data-stage]").forEach((s) => grow.observe(s)); void document.fonts?.ready.then(draw);
    window.addEventListener(HEARD, hear); return () => { window.clearInterval(timer); grow.disconnect(); window.removeEventListener(HEARD, hear); };
  }, [tale]);
  return <svg ref={ref} className="branch" aria-hidden="true" />;
}
