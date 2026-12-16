import { useEffect, useRef } from "react";

/**
 * A canvas of small dots, the landing page's one recurring motif.
 *
 * - mode "ambient": a slow diagonal wave over the whole field, faded out where
 *   `clear` says (an ellipse in the middle, so the headline stays quiet).
 * - mode "word": only the dots inside `word` light up, forming a dot-matrix
 *   wordmark; the pointer pushes a soft ripple through them.
 *
 * Colours come from CSS custom properties on the canvas (--dot, --dot-hi), so
 * the same component follows the light and dark themes. Everything stops under
 * prefers-reduced-motion and when the canvas is off screen.
 */
export function DotField({
  mode = "ambient",
  word = "intellirag",
  gap = 14,
  radius = 1.3,
  clear,
  hits = [],
  className,
}: {
  mode?: "ambient" | "word";
  word?: string;
  gap?: number;
  radius?: number;
  /** Fade the field out inside an ellipse: centre and radii as fractions of the canvas. */
  clear?: { x: number; y: number; rx: number; ry: number };
  /** Grid cells [col, row] (from the top left) painted in the accent, e.g. "retrieved" passages. */
  hits?: [number, number][];
  className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const hitKey = hits.map((h) => h.join(":")).join(",");

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const hitSet = new Set(hitKey ? hitKey.split(",") : []);
    let raf = 0;
    let visible = true;
    let w = 0;
    let h = 0;
    let cols = 0;
    let rows = 0;
    let mask: Uint8Array | null = null;
    const pointer = { x: -9999, y: -9999, t: 0 };
    let colors = readColors();

    function readColors() {
      const cs = getComputedStyle(canvas!);
      return {
        dot: cs.getPropertyValue("--dot").trim() || "rgba(255,255,255,.16)",
        hi: cs.getPropertyValue("--dot-hi").trim() || "#f3e15a",
        fg: cs.getPropertyValue("--dot-fg").trim() || "rgba(255,255,255,.85)",
      };
    }

    function buildMask() {
      if (mode !== "word") return null;
      const off = document.createElement("canvas");
      off.width = cols;
      off.height = rows;
      const o = off.getContext("2d");
      if (!o) return null;
      o.fillStyle = "#000";
      o.textBaseline = "middle";
      o.textAlign = "center";
      let size = rows * 0.95;
      o.font = `600 ${size}px Geist, system-ui, sans-serif`;
      const fit = (cols * 0.96) / Math.max(1, o.measureText(word).width);
      size = Math.min(size, size * fit);
      o.font = `600 ${size}px Geist, system-ui, sans-serif`;
      o.fillText(word, cols / 2, rows / 2 + size * 0.06);
      const data = o.getImageData(0, 0, cols, rows).data;
      const m = new Uint8Array(cols * rows);
      for (let i = 0; i < m.length; i++) m[i] = data[i * 4 + 3] > 110 ? 1 : 0;
      return m;
    }

    function resize() {
      const rect = canvas!.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = rect.width;
      h = rect.height;
      canvas!.width = Math.round(w * dpr);
      canvas!.height = Math.round(h * dpr);
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      cols = Math.max(1, Math.floor(w / gap));
      rows = Math.max(1, Math.floor(h / gap));
      mask = buildMask();
      colors = readColors();
    }

    function frame(now: number) {
      const t = reduce ? 0 : now / 1000;
      ctx!.clearRect(0, 0, w, h);
      const ox = (w - (cols - 1) * gap) / 2;
      const oy = (h - (rows - 1) * gap) / 2;
      const since = (now - pointer.t) / 1000;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = ox + c * gap;
          const y = oy + r * gap;
          if (mode === "word") {
            if (!mask || !mask[r * cols + c]) continue;
            const d = Math.hypot(x - pointer.x, y - pointer.y);
            const ripple = !reduce && since < 2.5 ? Math.max(0, 1 - Math.abs(d - since * 420) / 60) * (1 - since / 2.5) : 0;
            const shimmer = reduce ? 0.85 : 0.6 + 0.4 * Math.sin(t * 1.6 - c * 0.18 + r * 0.05);
            ctx!.globalAlpha = Math.min(1, shimmer + ripple);
            ctx!.fillStyle = ripple > 0.25 ? colors.hi : colors.fg;
            ctx!.beginPath();
            ctx!.arc(x, y, radius + ripple * 1.4, 0, Math.PI * 2);
            ctx!.fill();
            continue;
          }
          let a = 1;
          if (clear) {
            const dx = (x / w - clear.x) / clear.rx;
            const dy = (y / h - clear.y) / clear.ry;
            const e = Math.sqrt(dx * dx + dy * dy);
            a = Math.min(1, Math.max(0, (e - 0.75) / 0.6));
            if (a <= 0.02) continue;
          }
          const hit = hitSet.has(`${c}:${r}`);
          const wave = reduce ? 0.7 : 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * 2.6 - (c + r * 0.6) * 0.26));
          ctx!.globalAlpha = hit ? 1 : a * wave;
          ctx!.fillStyle = hit ? colors.hi : colors.dot;
          ctx!.beginPath();
          ctx!.arc(x, y, hit ? radius * 1.9 : radius * (0.75 + 0.25 * wave), 0, Math.PI * 2);
          ctx!.fill();
        }
      }
      ctx!.globalAlpha = 1;
      if (!reduce && visible) raf = requestAnimationFrame(frame);
    }

    resize();
    raf = requestAnimationFrame(frame);
    const ro = new ResizeObserver(() => {
      resize();
      if (reduce) frame(0);
    });
    ro.observe(canvas);
    const io = new IntersectionObserver(([entry]) => {
      const was = visible;
      visible = entry.isIntersecting;
      if (visible && !was && !reduce) raf = requestAnimationFrame(frame);
    });
    io.observe(canvas);
    const scheme = window.matchMedia("(prefers-color-scheme: light)");
    const onScheme = () => {
      colors = readColors();
      if (reduce) frame(0);
    };
    scheme.addEventListener("change", onScheme);
    const onMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      pointer.x = e.clientX - rect.left;
      pointer.y = e.clientY - rect.top;
      pointer.t = performance.now();
    };
    if (mode === "word") canvas.addEventListener("pointerenter", onMove);
    if (mode === "word") canvas.addEventListener("pointerdown", onMove);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      scheme.removeEventListener("change", onScheme);
      canvas.removeEventListener("pointerenter", onMove);
      canvas.removeEventListener("pointerdown", onMove);
    };
  }, [mode, word, gap, radius, clear?.x, clear?.y, clear?.rx, clear?.ry, hitKey]);

  return <canvas ref={ref} className={className} aria-hidden="true" />;
}
