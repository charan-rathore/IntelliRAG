import assert from "node:assert/strict";
import { test } from "node:test";

import { distinctiveTerms, isSupported, phraseBoost } from "./ranking";
import { GENERIC_OPS_TERMS, stemToken } from "./text";

/**
 * The generic-ops list is written as plain words, but every caller asks about
 * stemmed tokens (contentTokens maps stemToken). An entry whose stem differs
 * from the entry itself never matched, so the word kept full weight and could
 * carry the support gate on its own.
 */
test("generic ops terms stay generic in their inflected forms", () => {
  for (const word of [
    "services",
    "failures",
    "handling",
    "issues",
    "resources",
    "servers",
    "nodes",
  ]) {
    assert.ok(
      GENERIC_OPS_TERMS.has(stemToken(word)),
      `${word} stems to ${stemToken(word)}, which must be in GENERIC_OPS_TERMS`,
    );
  }
});

test("a question made only of generic ops words has no distinctive terms", () => {
  assert.deepEqual(distinctiveTerms("service failures and issues"), []);
});

test("a generic ops word does not create a phrase hit that passes the support gate", () => {
  const phrase = phraseBoost("pod failures", "pod failures during peak hours");
  assert.equal(phrase, 0, "failures is a generic ops term, so it must not form a phrase with pod");
  const signals = { idfRecall: 0, titleRecall: 0, phrase, topical: 0, dense: null, bm25: null };
  assert.equal(isSupported(signals, 0.3), false);
});
