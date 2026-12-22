import { useEffect, useMemo, useRef } from "react";
import type { DeskRun } from "@/lib/landing-desk";
import { layoutMap, passageAnchor } from "@/lib/motion/doc-map";
import { lampTarget, springTo, SWEEP_SECONDS, VISIT_SECONDS, type Lamp, type Rect } from "@/lib/motion/lamp";
import { DOC_MAP } from "./desk-data";
import { MAP, type Stage } from "./evidence-desk";

/**
 * The hero's background: a desk under one lamp. It carries no pattern of its
 * own; the lamp moves only when the product's attention does (lamp.ts), and
 * the document, the question box and the card cast the shadows that lamp
 * would give them. The light is worked out, not painted:
 *
 * - brightness follows a point source above a flat surface, cos/r²;
 * - a shadow is the ray from each point to the lamp meeting a raised panel,
 *   and its edge softens with the panel's height, as a real lamp's does;
 * - paper grain is lit from the lamp's side, so it shows most at low angles.
 *
 * It draws only while the lamp is moving. Without WebGL2, or if the context is
 * lost, the canvas stays hidden and the page keeps its plain background. With
 * reduced motion the lamp is placed once and holds still.
 */
const MAX_BOXES = 3;
const VERT = `#version 300 es
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);}`;
const FRAG = `#version 300 es
precision highp float;
uniform vec2 uSize; uniform float uScale; uniform vec4 uLamp; // x, y, height, power
uniform vec4 uBox[${MAX_BOXES}]; uniform vec2 uLift[${MAX_BOXES}]; // lift px, corner radius
uniform vec4 uPaper; uniform vec3 uBg; uniform float uDark;
out vec4 o;
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
// Long fibres one way, short ones the other: what paper looks like close up.
float fibre(vec2 p){return noise(p*vec2(.9,.16))*.5+noise(p*vec2(.2,.8)+40.)*.3+noise(p*1.4)*.2;}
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
 float g=fibre(p),k=1.2;
 vec2 n=vec2(fibre(p+vec2(k,0))-g,fibre(p+vec2(0,k))-g);
 float graze=dot(n,normalize(vec3(d,H)).xy);
 float lit=e*(1.-s*.8)*(1.+graze*(paper>.5?1.5:.5));
 vec3 warm=vec3(1.,.965,.9), c;
 if(uDark>.5) c=uBg+warm*(lit*mix(.15,.27,paper)+paper*.014);
 else c=uBg*(1.-vec3(.088,.094,.108)*(1.-clamp(lit,0.,1.))-s*e*vec3(.085,.088,.092))-paper*vec3(.006,.008,.014);
 float edge=smoothstep(0.,64.,uSize.y-p.y);              // meets the next section without a seam
 c=mix(uBg,c,edge)+(hash(gl_FragCoord.xy)-.5)/255.;       // dither, so the falloff never bands
 o=vec4(c,1.);}`;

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
    const loc = { size: u("uSize"), scale: u("uScale"), lamp: u("uLamp"), box: u("uBox"), lift: u("uLift"), paper: u("uPaper"), bg: u("uBg"), dark: u("uDark") };
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const light = window.matchMedia("(prefers-color-scheme: light)");
    const panels = { console: hero.querySelector<HTMLElement>(".lp-console"), card: hero.querySelector<HTMLElement>(".dk-card") };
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
      const to = lampTarget({ stage: sc.stage, refused: sc.run.outcome === "refused", typing: ty && !still, elapsed, console: box, card, map, kept });
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      let moving = !ty && ((sc.stage === "search" && elapsed < SWEEP_SECONDS) || (sc.stage === "gate" && elapsed < VISIT_SECONDS * kept.length));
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
      const scale = Math.min(1.5, window.devicePixelRatio || 1);
      const w = Math.round(o.width * scale), h = Math.round(o.height * scale);
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }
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
    const onLost = (e: Event) => { e.preventDefault(); lost = true; delete canvas.dataset.on; };
    canvas.addEventListener("webglcontextlost", onLost);
    motion.addEventListener("change", start);
    light.addEventListener("change", start);
    const io = new IntersectionObserver(([e]) => { seen = Boolean(e?.isIntersecting); if (seen) start(); });
    io.observe(canvas);
    const ro = new ResizeObserver(start);
    ro.observe(hero);
    for (const el of hero.querySelectorAll(".dk-card, .lp-console")) ro.observe(el);
    void document.fonts?.ready.then(start);
    start();
    return () => {
      cancelAnimationFrame(raf);
      wake.current = () => {};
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
