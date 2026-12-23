import * as THREE from "three";
import { SHEET, type Mark, type Print } from "./typeset";

/** A desk at night, one lamp, and the file printed out on it. One unit is 10 cm. */
const PW = 2.1, PH = PW * SHEET.h / SHEET.w, SEG = 40;
const TURN = 0.95, STROKE = 0.62;
const ease = (t: number) => 1 - Math.pow(1 - t, 3), swing = (t: number) => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const clamp = (v: number) => Math.max(0, Math.min(1, v));

/** Fine grain for the desk and the paper, so light has something to catch. */
function grain(size: number, low: number, high: number, stretch = 1) {
  const cv = document.createElement("canvas"); cv.width = cv.height = size;
  const ctx = cv.getContext("2d")!, img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) { let v = Math.random(); for (let x = 0; x < size; x++) {
    v = v + (Math.random() - v) / stretch; const c = low + (high - low) * v, i = (y * size + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = c; img.data[i + 3] = 255;
  } }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

export type Room = { lay(print: Print): void; mark(at: Mark[] | null, now?: boolean): void; frame(side: number, lift: number): void; size(w: number, h: number): void; scroll(v: number): void; draw(): void; busy(): boolean; dispose(): void };

export function buildRoom(canvas: HTMLCanvasElement, wake: () => void): Room {
  const gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "low-power" });
  gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFShadowMap;
  gl.toneMapping = THREE.ACESFilmicToneMapping; gl.toneMappingExposure = 1.05;
  const scene = new THREE.Scene(); scene.background = new THREE.Color("#07080b"); scene.fog = new THREE.Fog("#07080b", 5.5, 11);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 40);

  const deskGrain = grain(512, 96, 160, 14); deskGrain.repeat.set(3, 3);
  const desk = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.MeshStandardMaterial({ color: "#2a2320", roughness: 0.88, bumpMap: deskGrain, bumpScale: 0.5 }));
  desk.rotation.x = -Math.PI / 2; desk.receiveShadow = true; scene.add(desk);

  const lamp = new THREE.SpotLight("#ffe2bd", 78, 14, 0.56, 1, 1.7);
  lamp.castShadow = true; lamp.shadow.mapSize.set(2048, 2048); lamp.shadow.radius = 4; lamp.shadow.bias = -0.0006; lamp.shadow.normalBias = 0.004;
  lamp.shadow.camera.near = 1; lamp.shadow.camera.far = 9;
  scene.add(lamp, lamp.target, new THREE.HemisphereLight("#b9c0cf", "#1a1410", 0.26));

  const tooth = grain(256, 118, 138); tooth.repeat.set(6, 8);
  const paper = (map: THREE.Texture | null, tone = "#ffffff") => new THREE.MeshStandardMaterial({ map, color: tone, roughness: 0.94, bumpMap: tooth, bumpScale: 0.25, side: THREE.DoubleSide });
  const flat = () => { const g = new THREE.PlaneGeometry(PW, PH, 16, SEG); g.rotateX(-Math.PI / 2); return g; };
  const pile = new THREE.Group(); pile.rotation.y = 0.13; scene.add(pile);
  const under = [[0.05, -0.03, 0.035], [-0.04, 0.05, -0.05], [0.09, 0.02, 0.085]].map(([x, z, r], i) => {
    const m = new THREE.Mesh(flat(), paper(null, ["#efeae0", "#e9e4d9", "#e2dccf"][i])); m.position.set(x!, 0.012 - i * 0.004, z!); m.rotation.y = r!;
    m.castShadow = m.receiveShadow = true; pile.add(m); return m;
  });
  const sheet = () => { const m = new THREE.Mesh(flat(), paper(null)); m.castShadow = m.receiveShadow = true; pile.add(m); return m; };
  const top = sheet(), next = sheet(); next.visible = false; next.position.y = 0.0145; top.position.y = 0.017;

  /** Rolls a sheet away over the top of the pile, the way you flip a notepad, so it never crosses the words. t: 0 flat, 1 gone. */
  const rest = new Float32Array(top.geometry.attributes.position!.array as Float32Array);
  const roll = (t: number) => {
    const pos = top.geometry.attributes.position as THREE.BufferAttribute, a = pos.array as Float32Array, R = 0.3, edge = PH / 2 - t * (PH + Math.PI * R + 0.6);
    for (let i = 0; i < a.length; i += 3) {
      const x = rest[i]!, z = rest[i + 2]!, line = edge - x * 0.14, d = z - line;
      if (d <= 0 || t === 0) { a[i + 1] = 0.009 * Math.pow(Math.abs(x) / (PW / 2), 4) * (z > 0 ? 1.6 : 0.8); a[i + 2] = z; }
      else { const th = d / R; if (th < Math.PI) { a[i + 1] = R - Math.cos(th) * R; a[i + 2] = line + Math.sin(th) * R; } else { a[i + 1] = 2 * R; a[i + 2] = line - (d - Math.PI * R); } }
    }
    pos.needsUpdate = true; top.geometry.computeVertexNormals();
  };
  roll(0);

  // The ink: multiplied into the paper, with a pen's uneven edge.
  const inkMat = () => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.MultiplyBlending, premultipliedAlpha: true, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    uniforms: { t: { value: 0 }, wide: { value: 1 } },
    vertexShader: "varying vec2 u; void main(){ u=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
    fragmentShader: `varying vec2 u; uniform float t,wide;
      float n(float x){ return fract(sin(x*91.7)*4375.5); } float s(float x){ float i=floor(x); return mix(n(i),n(i+1.),smoothstep(0.,1.,fract(x))); }
      void main(){ float x=u.x*wide, e=.05+.05*s(x*9.); float m=smoothstep(e-.03,e+.03,u.y)*smoothstep(e-.03,e+.03,1.-u.y);
        m*=smoothstep(0.,.012,u.x)*smoothstep(t+.001,t-.012,u.x+.02*s(u.y*7.)); float w=.86+.14*s(u.y*13.+x*.7);
        gl_FragColor=vec4(mix(vec3(1.),vec3(1.,.90,.16),m*w),1.); }`,
  });
  const strokes = Array.from({ length: 4 }, () => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), inkMat()); m.visible = false; m.renderOrder = 2; pile.add(m); return m; });

  // The pen.
  const pen = new THREE.Group(), body = new THREE.MeshPhysicalMaterial({ color: "#f2cf1d", roughness: 0.34, clearcoat: 0.5, clearcoatRoughness: 0.3 }), dark = new THREE.MeshStandardMaterial({ color: "#17181b", roughness: 0.5 });
  const lathe = (pts: Array<[number, number]>, m: THREE.Material) => { const g = new THREE.Mesh(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 40), m); g.castShadow = true; pen.add(g); return g; };
  lathe([[0, 0], [0.018, 0], [0.024, 0.07], [0.036, 0.1]], new THREE.MeshStandardMaterial({ color: "#e8d72a", roughness: 0.9 }));
  lathe([[0.036, 0.09], [0.05, 0.12], [0.062, 0.24], [0.062, 0.27]], dark);
  lathe([[0.062, 0.27], [0.078, 0.3], [0.08, 0.36], [0.08, 1.16], [0.074, 1.2], [0, 1.21]], body);
  lathe([[0.0805, 0.62], [0.0812, 0.625], [0.0812, 0.9], [0.0805, 0.905]], new THREE.MeshStandardMaterial({ color: "#f6f2e6", roughness: 0.6 }));
  const REST = { p: new THREE.Vector3(0.1, 0.1, 0.6), r: new THREE.Euler(Math.PI / 2, 0, -1.08) };
  pen.position.copy(REST.p); pen.rotation.copy(REST.r); pile.add(pen);

  let print: Print | null = null, page = -1, side = 0.23, lift = 0, down = 0, last = 0, moving = false;
  const tex = new Map<HTMLCanvasElement, THREE.Texture>();
  const mapOf = (cv: HTMLCanvasElement) => { let t = tex.get(cv); if (!t) { t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = gl.capabilities.getMaxAnisotropy(); tex.set(cv, t); } return t; };
  const put = (m: THREE.Mesh, cv: HTMLCanvasElement) => { const mat = m.material as THREE.MeshStandardMaterial; mat.map = mapOf(cv); mat.needsUpdate = true; };
  const spot = (m: Mark) => new THREE.Vector3((m.x + m.w / 2) / SHEET.w * PW - PW / 2, 0.05, (m.y + m.h / 2) / SHEET.h * PH - PH / 2);
  const look = new THREE.Vector3(0, 0, -0.5), aim = look.clone(), lit = look.clone(), litAim = look.clone(); let near = 5.2, nearAim = 5.2;
  type Job = { marks: Mark[]; at: number; turn: boolean; swapped: boolean };
  let job: Job | null = null;

  const inkTo = (marks: Mark[], t: number) => {
    const total = marks.reduce((s, m) => s + m.w, 0); let gone = 0; const tip = new THREE.Vector3(); let on = false;
    strokes.forEach((s, i) => {
      const m = marks[i]; s.visible = !!m && t > 0; if (!m) return;
      const share = m.w / total, k = clamp((t - gone) / share), c = spot(m), w = (m.w + 16) / SHEET.w * PW; gone += share;
      s.position.set(c.x, 0.0305, c.z); s.scale.set(w, 1, (m.h + 2) / SHEET.h * PH);
      const u = (s.material as THREE.ShaderMaterial).uniforms; u.t!.value = k * 1.03; u.wide!.value = w * 6;
      if (k > 0 && (k < 1 || i === marks.length - 1)) { tip.set(c.x - w / 2 + w * k, 0.05, c.z); on = true; }
    });
    return on ? tip : null;
  };
  const penDown = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.5, 0, -0.62)), penRest = new THREE.Quaternion().setFromEuler(REST.r);
  const hold = (at: THREE.Vector3, k: number) => { pen.position.lerpVectors(REST.p, at, k); pen.position.y += Math.sin(k * Math.PI) * 0.35; pen.quaternion.slerpQuaternions(penRest, penDown, k); };

  const room: Room = {
    lay(p) {
      print = p; for (const [cv, t] of tex) if (!p.pages.includes(cv)) { t.dispose(); tex.delete(cv); }
      page = 0; put(top, p.pages[0]!); roll(0); top.visible = true; next.visible = false; job = null; inkTo([], 0); hold(REST.p, 0);
      aim.set(0, 0, -0.55); litAim.copy(aim); nearAim = 5.2; moving = true; wake();
    },
    mark(marks, now) {
      if (!print) return;
      if (!marks?.length) { job = null; inkTo([], 0); hold(REST.p, 0); aim.set(0, 0, -0.35); litAim.copy(aim); nearAim = 5.0; moving = true; wake(); return; }
      const first = marks[0]!, same = marks.filter((m) => m.page === first.page).slice(0, 4), turn = first.page !== page;
      inkTo([], 0);
      const c = spot(first); c.applyEuler(pile.rotation); aim.set(0, 0, Math.max(-0.9, Math.min(0.75, c.z - 0.1))); litAim.set(0.15, 0, c.z); nearAim = 4.5;
      REST.p.set(-0.28, 0.1, spot(same[same.length - 1]!).z + 0.42);
      if (now) { if (turn) { put(top, print.pages[first.page]!); page = first.page; } job = null; inkTo(same, 1); look.copy(aim); lit.copy(litAim); near = nearAim; hold(REST.p, 0); moving = true; wake(); return; }
      if (turn) { put(next, print.pages[first.page]!); next.visible = true; }
      job = { marks: same, at: performance.now(), turn, swapped: !turn }; page = first.page; moving = true; wake();
    },
    frame(s, l) { side = s; lift = l; moving = true; wake(); },
    size(w, h) { gl.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); gl.setSize(w, h, false); cam.aspect = w / h; cam.fov = w < 760 ? 40 : 30; moving = true; wake(); },
    scroll(v) { down = v; moving = true; wake(); },
    busy: () => moving || job !== null,
    draw() {
      const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now;
      if (job) {
        const s = (now - job.at) / 1000, wait = job.turn ? TURN * 0.8 : 0.12;
        if (job.turn && !job.swapped) { const k = clamp(s / TURN); roll(swing(k)); if (k === 1) { job.swapped = true; put(top, print!.pages[page]!); roll(0); next.visible = false; } }
        const t = s - wait, len = STROKE + job.marks.length * 0.22;
        if (t > 0 && job.swapped) {
          const tip = inkTo(job.marks, clamp((t - 0.38) / len));
          const from = spot(job.marks[0]!); from.x -= (job.marks[0]!.w / 2 + 8) / SHEET.w * PW;
          const lastMark = job.marks[job.marks.length - 1]!, to = spot(lastMark); to.x += lastMark.w / 2 / SHEET.w * PW;
          if (t < 0.38) hold(from, ease(t / 0.38)); else if (t < 0.38 + len) { if (tip) { hold(tip, 1); } } else { const k = clamp((t - 0.38 - len) / 0.6); hold(to, 1 - swing(k)); if (k === 1) job = null; }
        }
      }
      const f = 1 - Math.exp(-dt * 4.2); look.lerp(aim, f); lit.lerp(litAim, 1 - Math.exp(-dt * 6)); near += (nearAim - near) * f;
      moving = look.distanceTo(aim) > 0.0006 || lit.distanceTo(litAim) > 0.0006 || Math.abs(near - nearAim) > 0.0006;
      const d = near * (cam.aspect < 0.8 ? 1.35 : 1);
      cam.position.set(look.x + 0.25, d * 0.82 + down * 1.2, look.z + d * 0.57); cam.lookAt(look.x, 0, look.z);
      const W = gl.domElement.width, H = gl.domElement.height; cam.setViewOffset(W, H, -W * side, H * (lift + down * 0.5), W, H);
      lamp.position.set(lit.x - 1.1, 4.6, lit.z - 1.35); lamp.target.position.copy(lit);
      gl.render(scene, cam);
    },
    dispose() { for (const t of tex.values()) t.dispose(); gl.dispose(); under.length = 0; },
  };
  return room;
}
