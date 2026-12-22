import { useEffect, useMemo, useRef } from "react";
import type { DeskRun } from "@/lib/landing-desk";
import { layoutMap, passageAnchor } from "@/lib/motion/doc-map";
import { lampTarget, springTo, SWEEP_SECONDS, VISIT_SECONDS, type Lamp, type Rect } from "@/lib/motion/lamp";
import { DOC_MAP, PAGE } from "./desk-data";
import { MAP, type Stage } from "./evidence-desk";

/**
 * The hero's background: the source, in the dark. It's the demo README's real
 * text (desk-data.ts, PAGE), printed across the hero and invisible until light
 * reaches it. One lamp does the finding. It goes where the product's attention
 * goes (lamp.ts); move over the page and it's yours to read with. Lines it has
 * passed keep a fading glow. When passages clear the gate, the words the answer
 * cites light up in highlighter, and stay lit with the lamp gone.
 *
 * The light is worked out, not painted: brightness is a point source above a
 * flat surface, cos/r², and the panels block it, with an edge that softens
 * with their height. In the dark theme unlit means black, not grey.
 *
 * It draws only while something moves. Without WebGL2, or if the context is
 * lost, the canvas stays hidden and the page keeps its plain background. With
 * reduced motion the lamp is placed once, holds still and ignores the pointer.
 */
const MAX_BOXES = 3;
/** Lamp positions remembered for the afterglow, how often one is kept, and how long it lasts. */
const TRAIL = 14, TRAIL_EVERY = 70, TRAIL_LIFE = 1900;
const VERT = `#version 300 es
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);}`;
const FRAG = `#version 300 es
precision highp float;
uniform vec2 uSize; uniform float uScale; uniform vec4 uLamp; // x, y, height, power
uniform vec4 uBox[${MAX_BOXES}]; uniform vec2 uLift[${MAX_BOXES}]; // lift px, corner radius
uniform vec3 uTrail[${TRAIL}]; uniform float uFound;               // where the lamp has been; 0..1 the cited words lit
uniform vec4 uPaper, uQuiet; uniform vec3 uBg; uniform float uDark; uniform sampler2D uInk;
out vec4 o;
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float sdBox(vec2 p,vec4 b,float r){vec2 h=b.zw*.5;vec2 q=abs(p-b.xy-h)-h+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}
float shadow(vec2 p,vec4 b,vec2 l){
 if(b.z<=0.)return 0.;
 float t=l.x/uLamp.z; vec2 q=p+(uLamp.xy-p)*t;           // where the ray crosses the panel's height
 float soft=1.5+34.*t/(1.-min(t,.8));                     // penumbra of a lamp 34 px across
 return 1.-smoothstep(-soft,soft,sdBox(q,b,l.y));}
void main(){
 vec2 p=vec2(gl_FragCoord.x,uSize.y*uScale-gl_FragCoord.y)/uScale;
 vec2 d=uLamp.xy-p; float H=uLamp.z;
 float e=pow(1.+dot(d,d)/(H*H),-1.5)*uLamp.w;
 float s=0.; for(int i=0;i<${MAX_BOXES};i++) s=max(s,shadow(p,uBox[i],uLift[i])*(i==0?.7:1.));
 float paper=uPaper.z>0.?1.-smoothstep(-.6,.6,sdBox(p,uPaper,3.)):0.;
 s*=1.-paper;                                             // the sheet does not shade itself
 float lit=e*(1.-s*.92);
 float glow=0.; for(int i=0;i<${TRAIL};i++){vec2 g=uTrail[i].xy-p; glow=max(glow,uTrail[i].z*exp(-dot(g,g)/26000.));}
 vec2 page=texture(uInk,p/uSize).rg;                      // r: letters, g: the cited words' highlighter
 float quiet=smoothstep(4.,34.,sdBox(p,uQuiet,24.));      // the desk stays clear
 float edge=smoothstep(0.,70.,uSize.y-p.y);               // meets the next section without a seam
 float k=page.r*(1.-paper)*quiet, mark=page.g*(1.-paper)*quiet*uFound;
 vec3 warm=vec3(1.,.965,.89), yellow=vec3(.953,.878,.345), c;
 if(uDark>.5){
  c=uBg+warm*(k*(lit*lit*.75+lit*.2+glow*.34)+paper*lit*.17+lit*lit*.035);
  c=mix(c,yellow*(.16+.1*lit)+k*yellow*.95,mark);
 }else{
  c=uBg*(1.-vec3(.05,.053,.06)*(1.-clamp(lit,0.,1.))-s*e*vec3(.085,.088,.092));
  c=mix(c,yellow,mark*.85);
  c-=k*mix(.03+lit*lit*.42+glow*.12,.8,mark)*vec3(1.,1.,.97)+paper*vec3(.006,.008,.014);
 }
 c=mix(uBg,c,edge)+(hash(gl_FragCoord.xy)-.5)/255.;       // dither, so the falloff never bands
 o=vec4(c,1.);}`;

const PITCH = 19, COLUMN = 452;
/** Columns are centred on the hero, and the cited lines go in the middle one. */
const grid = (w: number) => {
  const cols = Math.ceil(w / COLUMN) + 1, focus = Math.floor(cols / 2);
  // Narrow screens hold one column: start it at the edge so its lines are whole.
  const left = w < COLUMN * 2 ? 20 - focus * COLUMN : w / 2 - (cols * COLUMN) / 2 + 12;
  return { cols, focus, left };
};
/** The middle of the cited lines. */
const foundAt = (w: number, band: number) => {
  const { focus, left } = grid(w);
  return { x: Math.min(w / 2, left + focus * COLUMN + 200) , y: band + 62 };
};

/**
 * Prints the README across the hero as columns of one continuous text. Which
 * line starts where is free, so the cited lines are placed where they can be
 * seen: in the clear band under the panels.
 */
function printPage(w: number, h: number, scale: number, band: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = Math.round(w * scale);
  c.height = Math.round(h * scale);
  const ctx = c.getContext("2d")!;
  ctx.scale(scale, scale);
  ctx.globalCompositeOperation = "lighter"; // letters in red and highlighter in green share the canvas
  ctx.font = `12.5px "Geist Mono", ui-monospace, Menlo, monospace`;
  ctx.letterSpacing = "0.01px"; // turns ligatures off, so "####" stays four marks
  ctx.textBaseline = "middle";
  const em = ctx.measureText("0").width;
  const rows = Math.ceil(h / PITCH), { cols, focus, left } = grid(w);
  const first = PAGE.findIndex(([, m]) => m) - Math.floor(band / PITCH) - focus * rows;
  for (let i = 0; i < rows * cols; i++) {
    const n = (((first + i) % PAGE.length) + PAGE.length) % PAGE.length;
    const [text, mark] = PAGE[n]!;
    const col = Math.floor(i / rows), x = left + col * COLUMN, y = (i % rows) * PITCH + PITCH / 2;
    if (mark && col === focus) {
      ctx.fillStyle = "#0f0";
      ctx.fillRect(x + mark[0] * em - 3, y - PITCH / 2 + 1, mark[1] * em + 6, PITCH - 2);
    }
    ctx.fillStyle = "#f00";
    ctx.fillText(text, x, y);
  }
  return c;
}

function program(gl: WebGL2RenderingContext): WebGLProgram | null {
  const p = gl.createProgram();
  if (!p) return null;
  for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
    const s = gl.createShader(type);
    if (!s) return null;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    gl.attachShader(p, s);
    gl.deleteShader(s);
  }
  gl.linkProgram(p);
  if (gl.getProgramParameter(p, gl.LINK_STATUS)) return p;
  gl.deleteProgram(p);
  return null;
}

const rgb = (css: string): [number, number, number] => {
  const m = css.match(/[\d.]+/g)?.map(Number) ?? [];
  return [(m[0] ?? 0) / 255, (m[1] ?? 0) / 255, (m[2] ?? 0) / 255];
};

export function EvidenceField({ scene, typing }: { scene: { stage: Stage; run: DeskRun }; typing: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const layout = useMemo(() => layoutMap(DOC_MAP, MAP), []);
  const live = useRef({ scene, typing, since: 0 });
  const wake = useRef<() => void>(() => {});

  useEffect(() => {
    const stageChanged = live.current.scene.stage !== scene.stage || live.current.scene.run !== scene.run;
    live.current = { scene, typing, since: stageChanged ? performance.now() : live.current.since };
    wake.current();
  }, [scene, typing]);

  useEffect(() => {
    const canvas = ref.current;
    const hero = canvas?.parentElement;
    if (!canvas || !hero) return;
    const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, powerPreference: "low-power" });
    const prog = gl && program(gl);
    if (!gl || !prog) return;
    gl.useProgram(prog);
    gl.bindVertexArray(gl.createVertexArray());
    const u = (name: string) => gl.getUniformLocation(prog, name);
    const loc = { size: u("uSize"), scale: u("uScale"), lamp: u("uLamp"), box: u("uBox"), lift: u("uLift"), paper: u("uPaper"), quiet: u("uQuiet"), trail: u("uTrail"), found: u("uFound"), bg: u("uBg"), dark: u("uDark") };
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const light = window.matchMedia("(prefers-color-scheme: light)");
    const panels = { console: hero.querySelector<HTMLElement>(".lp-console"), card: hero.querySelector<HTMLElement>(".dk-card") };
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, k, v);
    let printed = "";
    /** The visitor's hand on the lamp: where, and until when. */
    let hand = { x: 0, y: 0, until: 0 };
    const trail: Array<{ x: number; y: number; at: number }> = [];
    let found = 0;
    let lamp: Lamp | null = null;
    const vel = { x: 0, y: 0, height: 0, power: 0 };
    let raf = 0, last = 0, seen = true, lost = false;

    const frame = (now: number) => {
      raf = 0;
      if (lost || !seen) return;
      const o = canvas.getBoundingClientRect();
      const rect = (sel: string): Rect | null => {
        const r = hero.querySelector(sel)?.getBoundingClientRect();
        return r && r.width ? { x: r.left - o.left, y: r.top - o.top, w: r.width, h: r.height } : null;
      };
      const box = rect(".lp-console"), card = rect(".dk-card"), map = rect(".dk-map-canvas");
      if (!box || !card || !o.width) return;
      const { scene: sc, typing: ty, since } = live.current;
      const still = motion.matches;
      const elapsed = still ? 99 : (now - since) / 1000;
      const kept = map ? sc.run.passages.filter((p) => p.kept).flatMap((p) => {
        const a = passageAnchor(layout, p.chunk);
        return a ? [{ x: map.x + a.x - MAP.colWidth / 2, y: map.y + a.y }] : [];
      }) : [];
      // The source reads as text around the desk, not in the slivers between its panels.
      const foot = Math.max(box.y + box.h, card.y + card.h), title = rect(".lp-h1") ?? box;
      const top = Math.min(title.y, card.y), side = Math.min(title.x, box.x);
      const desk = { x: side, y: top, w: Math.max(card.x + card.w, box.x + box.w) - side, h: foot - top };
      const band = foot + 44;
      const to = lampTarget({ band: { x: 0, y: band, w: o.width, h: Math.max(60, o.height - band - 60) }, found: foundAt(o.width, band), stage: sc.stage, refused: sc.run.outcome === "refused", typing: ty && !still, elapsed, console: box, card, map, kept });
      if (hand.until > now && !still && !ty) Object.assign(to, { x: hand.x - o.left, y: hand.y - o.top, height: 190, power: 1.35 });
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      let moving = hand.until > now || (!ty && ((sc.stage === "search" && elapsed < SWEEP_SECONDS) || (sc.stage === "gate" && elapsed < VISIT_SECONDS * kept.length)));
      if (!lamp || still) { lamp = to; moving = false; }
      else {
        const next = { ...lamp };
        for (const key of ["x", "y", "height", "power"] as const) {
          // The lamp swings faster than it rises or dims.
          const [v, w] = springTo(lamp[key], vel[key], to[key], key === "x" || key === "y" ? 9 : 7, dt);
          next[key] = v;
          vel[key] = w;
          if (Math.abs(v - to[key]) > (key === "power" ? 0.002 : 0.2)) moving = true;
        }
        lamp = next;
      }
      if (still) trail.length = 0;
      else if (!trail.length || now - trail[0]!.at > TRAIL_EVERY) { trail.unshift({ x: lamp.x, y: lamp.y, at: now }); trail.length = Math.min(trail.length, TRAIL); }
      // The cited words light once the lamp has visited what the gate kept.
      const lit = sc.run.outcome === "cited" && (sc.stage === "answer" || (sc.stage === "gate" && elapsed > VISIT_SECONDS)) && !ty ? 1 : 0;
      found = still ? lit : found + Math.sign(lit - found) * Math.min(Math.abs(lit - found), dt / 0.5);
      if (found !== lit || (!still && trail.some((t) => Math.hypot(t.x - lamp!.x, t.y - lamp!.y) > 4 && now - t.at < TRAIL_LIFE))) moving = true;
      const scale = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.round(o.width * scale), h = Math.round(o.height * scale);
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }
      const key = `${w}x${h}:${Math.round(band / PITCH)}`;
      if (printed !== key) {
        printed = key;
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, printPage(o.width, o.height, scale, band));
      }
      // On a phone only the band is wide enough for whole lines.
      if (o.width < COLUMN * 2) gl.uniform4f(loc.quiet, -60, -60, o.width + 120, foot + 60);
      else gl.uniform4f(loc.quiet, desk.x, desk.y, desk.w, desk.h);
      gl.uniform3fv(loc.trail, Array.from({ length: TRAIL }, (_, i) => {
        const t = trail[i];
        return t ? [t.x, t.y, Math.max(0, 1 - (now - t.at) / TRAIL_LIFE)] : [0, 0, 0];
      }).flat());
      gl.uniform1f(loc.found, found * found * (3 - 2 * found));
      const paper = map ? { x: map.x - 12, y: map.y - 12, w: map.w + 24, h: map.h + 24 } : null;
      const none = { x: 0, y: 0, w: 0, h: 0 };
      gl.uniform2f(loc.size, o.width, o.height);
      gl.uniform1f(loc.scale, scale);
      gl.uniform4f(loc.lamp, lamp.x, lamp.y, lamp.height, lamp.power);
      gl.uniform4fv(loc.box, [paper ?? none, box, card].flatMap((b) => [b.x, b.y, b.w, b.h]));
      gl.uniform2fv(loc.lift, [5, 3, 16, 18, 22, 18]);
      gl.uniform4f(loc.paper, ...(Object.values(paper ?? none) as [number, number, number, number]));
      gl.uniform3f(loc.bg, ...rgb(getComputedStyle(hero.closest(".lp") ?? hero).backgroundColor));
      gl.uniform1f(loc.dark, light.matches ? 0 : 1);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      // The raised panels are the page's own elements, so they catch the same
      // light in CSS: the lamp's position over each, its spread and strength.
      for (const [el, r] of [[panels.console, box], [panels.card, card]] as const) {
        el?.style.setProperty("--lamp", `${(lamp.x - r.x).toFixed(1)}px ${(lamp.y - r.y).toFixed(1)}px`);
        el?.style.setProperty("--lamp-r", `${(lamp.height * 1.9).toFixed(0)}px`);
        el?.style.setProperty("--lamp-p", `${(Math.min(1, lamp.power * 0.8) * 100).toFixed(1)}%`);
      }
      canvas.dataset.on = "";
      if (moving) raf = requestAnimationFrame(frame);
      else last = 0;
    };
    const start = () => { if (!raf) raf = requestAnimationFrame(frame); };
    wake.current = start;
    const onPointer = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || motion.matches) return;
      hand = { x: e.clientX, y: e.clientY, until: performance.now() + 1800 };
      start();
    };
    hero.addEventListener("pointermove", onPointer, { passive: true });
    const onLost = (e: Event) => { e.preventDefault(); lost = true; delete canvas.dataset.on; };
    canvas.addEventListener("webglcontextlost", onLost);
    motion.addEventListener("change", start);
    light.addEventListener("change", start);
    const io = new IntersectionObserver(([e]) => { seen = Boolean(e?.isIntersecting); if (seen) start(); });
    io.observe(canvas);
    const ro = new ResizeObserver(start);
    ro.observe(hero);
    for (const el of hero.querySelectorAll(".dk-card, .lp-console")) ro.observe(el);
    void document.fonts?.ready.then(() => { printed = ""; start(); });
    start();
    return () => {
      cancelAnimationFrame(raf);
      wake.current = () => {};
      hero.removeEventListener("pointermove", onPointer);
      canvas.removeEventListener("webglcontextlost", onLost);
      motion.removeEventListener("change", start);
      light.removeEventListener("change", start);
      io.disconnect();
      ro.disconnect();
      gl.deleteProgram(prog);
    };
  }, [layout]);

  return <canvas ref={ref} className="lp-field" aria-hidden="true" />;
}
