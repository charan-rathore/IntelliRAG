import assert from "node:assert/strict";
import { test } from "node:test";
import { DOC_MAP } from "../../components/landing/desk-data";
import { layoutMap, passageAnchor } from "./doc-map";

const opts = { cols: 4, colWidth: 36, gap: 8, pitch: 2 };

test("every non-empty README line becomes one stroke inside its column", () => {
  const m = layoutMap(DOC_MAP, opts);
  assert.equal(m.strokes.length, DOC_MAP.filter((l) => l[0] > 0).length);
  for (const s of m.strokes) {
    const col = Math.floor(s.x / (opts.colWidth + opts.gap));
    assert.ok(s.x + s.w <= col * (opts.colWidth + opts.gap) + opts.colWidth + 1e-9, "stroke overflows its column");
  }
  assert.equal(m.height, Math.ceil(DOC_MAP.length / opts.cols) * opts.pitch);
});

test("each passage occupies one contiguous run per column, in document order", () => {
  const m = layoutMap(DOC_MAP, opts);
  for (const [, list] of m.spans) {
    assert.ok(list.length <= 2, "a passage spans at most a column break");
    for (const s of list) assert.ok(s.y1 > s.y0);
  }
  const chunks = [...new Set(DOC_MAP.map((l) => l[3]))];
  assert.deepEqual(chunks, [...chunks].sort((a, b) => a - b));
});

test("a thread leaves from the passage's right edge", () => {
  const m = layoutMap(DOC_MAP, opts);
  const a = passageAnchor(m, 4)!;
  const s = m.spans.get(4)!.find((x) => a.y >= x.y0 && a.y <= x.y1)!;
  assert.equal(a.x, s.x + s.w);
  assert.equal(passageAnchor(m, 999), null);
});
