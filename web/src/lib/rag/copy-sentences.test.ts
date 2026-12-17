import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";

// Text people read in the lab: onboarding and refusal notes, the score
// explainer, drop reasons in the evidence panel, and app errors. A mechanical
// dash replacement once turned "—" into ". " and left sentences like
// "The answer is Not in the indexed corpus. not a weather-keyword shortcut."
// Every sentence here should start with a capital (or code). corpus.ts is left
// out: it is indexed seed content, not interface copy.
const FILES = ["lib/rag/onboarding.ts", "lib/rag/ranking.ts", "lib/app-data/errors.ts"];
const ABBREV = /\b(?:e\.g|i\.e|vs|etc|approx)\.$/i;

function brokenSentences(source: string): string[] {
  const out: string[] = [];
  const literals = source.match(/"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g) ?? [];
  for (const lit of literals) {
    for (const m of lit.matchAll(/([A-Za-z0-9)\]%])\.\s+([a-z])/g)) {
      const before = lit.slice(0, (m.index ?? 0) + m[1]!.length + 1);
      if (ABBREV.test(before)) continue;
      out.push(lit.slice(Math.max(0, (m.index ?? 0) - 40), (m.index ?? 0) + 40));
    }
  }
  return out;
}

test("interface copy has no sentence fragments starting in lowercase", () => {
  const broken = FILES.flatMap((f) =>
    brokenSentences(readFileSync(resolve(import.meta.dirname, "../..", f), "utf8")).map((s) => `${f}: …${s}…`),
  );
  assert.deepEqual(broken, []);
});

test("the detector sees the broken form and accepts normal text", () => {
  assert.equal(brokenSentences('"Not in the indexed corpus. not a weather-keyword shortcut."').length, 1);
  assert.equal(brokenSentences('"Duplicate passage: the same text is already packed. Inspect only."').length, 0);
  assert.equal(brokenSentences('"Use a model, e.g. a local one."').length, 0);
});
