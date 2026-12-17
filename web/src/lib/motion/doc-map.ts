/**
 * The hero's document map: the whole p-queue README drawn the way an editor's
 * minimap draws a file. Each stroke is a real line at its real length and
 * indent, headings and code are told apart, and every line knows which
 * passage (chunk) it belongs to, so the desk can light the passages retrieval
 * actually looked at and the ones the gate kept.
 *
 * Pure: doc-map.tsx only paints what `layoutMap` returns.
 */
import type { MapLine } from "../landing-desk";

export type MapStroke = { x: number; y: number; w: number; kind: 0 | 1 | 2; chunk: number };
export type MapSpan = { x: number; y0: number; y1: number; w: number };
export type MapLayout = { strokes: MapStroke[]; spans: Map<number, MapSpan[]>; width: number; height: number };

export type MapOptions = { cols: number; colWidth: number; gap: number; pitch: number; maxChars?: number };

/** Lays the document out top to bottom, column by column, like pages side by side. */
export function layoutMap(lines: readonly MapLine[], o: MapOptions): MapLayout {
  const per = Math.ceil(lines.length / o.cols);
  const scale = o.colWidth / (o.maxChars ?? 100);
  const strokes: MapStroke[] = [];
  const spans = new Map<number, MapSpan[]>();
  lines.forEach(([len, indent, kind, chunk], i) => {
    const col = Math.floor(i / per);
    const x0 = col * (o.colWidth + o.gap);
    const y = (i % per) * o.pitch;
    const x = x0 + Math.min(indent * scale, o.colWidth * 0.3);
    const w = len ? Math.max(1, Math.min(len * scale, x0 + o.colWidth - x)) : 0;
    if (w) strokes.push({ x, y, w, kind, chunk });
    const list = spans.get(chunk) ?? [];
    const last = list[list.length - 1];
    if (last && last.x === x0) last.y1 = y + o.pitch;
    else list.push({ x: x0, y0: y, y1: y + o.pitch, w: o.colWidth });
    spans.set(chunk, list);
  });
  return { strokes, spans, width: o.cols * o.colWidth + (o.cols - 1) * o.gap, height: per * o.pitch };
}

/** Where a thread from a passage leaves the map: its right edge, a third of the way down its tallest piece. */
export function passageAnchor(layout: MapLayout, chunk: number): { x: number; y: number } | null {
  const list = layout.spans.get(chunk);
  if (!list?.length) return null;
  const s = list.reduce((a, b) => (b.y1 - b.y0 > a.y1 - a.y0 ? b : a));
  return { x: s.x + s.w, y: s.y0 + (s.y1 - s.y0) / 3 };
}
