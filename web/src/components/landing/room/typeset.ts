/**
 * Sets a file the way it would come out of a printer: a page at a time, on real
 * margins. Keeps a note of where every line of the source landed, so the light
 * and the pen know where to go.
 */
export type Mark = { page: number; x: number; y: number; w: number; h: number };
export type Print = { pages: HTMLCanvasElement[]; where: (line: number, words?: string) => Mark[]; name: string };

const W = 1240, H = 1754, L = 132, R = 118, TOP = 150, FOOT = 150;
const INK = "#1b1a18", SOFT = "#5d5a55";
const SANS = '"Hanken Grotesk", system-ui, sans-serif', MONO = '"Geist Mono", ui-monospace, monospace';
type Run = { t: string; font: string; colour: string };

/** Links, bold and code, without their marks: nobody prints asterisks. */
function runs(s: string, size: number, weight = 400): Run[] {
  const out: Run[] = [];
  const clean = s.replace(/<[^>]+>/g, "").replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");
  for (const t of clean.match(/`[^`]+`|\*\*[^*]+\*\*|[^`*]+|[`*]/g) ?? []) {
    if (t[0] === "`" && t.length > 1) out.push({ t: t.slice(1, -1), font: `450 ${size * 0.9}px ${MONO}`, colour: INK });
    else if (t.startsWith("**") && t.length > 4) out.push({ t: t.slice(2, -2), font: `650 ${size}px ${SANS}`, colour: INK });
    else if (t !== "*") out.push({ t, font: `${weight} ${size}px ${SANS}`, colour: INK });
  }
  return out;
}

export function typeset(text: string, name: string, only?: { from: number; to: number }): Print {
  const pages: HTMLCanvasElement[] = [], rows: Array<Mark & { line: number }> = [];
  let ctx!: CanvasRenderingContext2D, y = 0;
  const turn = () => {
    const cv = document.createElement("canvas");
    cv.width = W; cv.height = H; ctx = cv.getContext("2d")!;
    ctx.fillStyle = "#f4f1ea"; ctx.fillRect(0, 0, W, H);
    pages.push(cv); y = TOP;
    ctx.textBaseline = "alphabetic"; ctx.fillStyle = SOFT; ctx.font = `450 19px ${SANS}`;
    ctx.fillText(name, L, 84); const n = String(pages.length); ctx.fillText(n, W - R - ctx.measureText(n).width, 84);
  };
  turn();
  const lines = text.split("\n");
  let code = false, blank = true;
  for (let i = only?.from ?? 0; i < Math.min(lines.length, only?.to ?? 1e9); i++) {
    const raw = lines[i]!;
    if (/^\s*(?:```|~~~)/.test(raw)) { code = !code; y += code ? 12 : 16; continue; }
    if (!raw.trim()) { if (!blank) y += code ? 30 : 17; blank = true; continue; }
    if (!code && (/^\s*\[!?\[|^\s*<|^\s*\[[^\]]+\]:|^\s*\[!\w+\]/.test(raw) || /^>\s*\[!\w+\]/.test(raw))) continue;
    blank = false;
    if (code) {
      if (y + 30 > H - FOOT) turn();
      ctx.fillStyle = "#e9e5dc"; ctx.fillRect(L - 18, y - 2, W - L - R + 36, 31);
      ctx.font = `430 20px ${MONO}`; ctx.fillStyle = INK; const t = raw.replace(/\t/g, "  ").slice(0, 78);
      ctx.fillText(t, L, y + 21); rows.push({ line: i + 1, page: pages.length - 1, x: L + (t.length - t.trimStart().length) * 12, y: y - 1, w: ctx.measureText(t.trim()).width, h: 30 }); y += 30; continue;
    }
    const h = /^(#{1,6})\s+(.*)/.exec(raw), item = /^(\s*)(?:[-*+]|\d+\.)\s+(.*)/.exec(raw), quote = /^>\s?(.*)/.exec(raw);
    const size = h ? [52, 36, 29, 25, 24, 24][h[1]!.length - 1]! : 24, lead = h ? size * 1.24 : 37;
    if (h) { y += h[1]!.length < 3 ? 34 : 24; if (y + lead + 90 > H - FOOT) turn(); }
    const indent = item ? 30 + item[1]!.length * 9 : quote ? 24 : 0, left = L + indent, right = W - R;
    const words = runs(h ? h[2]! : item ? item[2]! : quote ? quote[1]! : raw, size, h ? 650 : 400).flatMap((r) => (r.t.match(/\s+|\S+/g) ?? []).map((t) => ({ ...r, t })));
    if (y + lead > H - FOOT) turn();
    if (item) { ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(left - 16, y + lead - 18, 3.2, 0, 7); ctx.fill(); }
    let x = left, from = left;
    const end = () => { if (x > from) rows.push({ line: i + 1, page: pages.length - 1, x: from, y: y + (h ? 2 : 3), w: x - from, h: lead - 3 }); };
    for (const w of words) {
      ctx.font = w.font; const wide = ctx.measureText(w.t).width;
      if (x + wide > right && w.t.trim()) { end(); y += lead; if (y + lead > H - FOOT) turn(); x = left; from = left; }
      if (!w.t.trim() && x === left) continue;
      ctx.font = w.font; ctx.fillStyle = w.colour; ctx.fillText(w.t, x, y + lead - (h ? size * 0.26 : 11)); x += wide;
    }
    end(); if (quote) { ctx.fillStyle = "#c9c4b8"; ctx.fillRect(L, y, 4, lead); }
    y += lead + (h ? 8 : 0);
  }
  return { pages, name, where: (line) => rows.filter((r) => r.line === line).map(({ line: _, ...m }) => m) };
}
export const SHEET = { w: W, h: H };
