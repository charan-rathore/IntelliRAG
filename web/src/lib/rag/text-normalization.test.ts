/**
 * Unicode form must not decide whether a document can be found.
 *
 * "München" stored in decomposed form (NFD - common in PDF text extraction,
 * macOS filenames, and some web sources) tokenized as ["mu", "nchen"] while
 * the same word typed in composed form (NFC) tokenizes as ["münchen"]:
 * zero lexical overlap, so a document about Munich was invisible to the
 * person searching for Munich. The unicode tokenizer fix (#45) covered
 * non-ASCII scripts but not normalization form.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { tokenize, contentTokens, snippet } from "./text.ts";
import { BM25Index } from "./bm25.ts";

describe("unicode normalization", () => {
  it("tokenizes NFD and NFC input to the same tokens", () => {
    const nfc = tokenize("München café".normalize("NFC"));
    const nfd = tokenize("München café".normalize("NFD"));
    assert.deepEqual(nfd, nfc, `NFD ${JSON.stringify(nfd)} !== NFC ${JSON.stringify(nfc)}`);
  });

  it("keeps decomposed words whole instead of splitting at the combining mark", () => {
    const tokens = tokenize("München".normalize("NFD"));
    assert.ok(tokens.includes("münchen"), JSON.stringify(tokens));
    assert.ok(!tokens.includes("nchen"), JSON.stringify(tokens));
  });

  it("BM25 finds an NFD document with an NFC query", () => {
    const body = "München hosts the October fair every year".normalize("NFD");
    const index = new BM25Index([
      { id: "doc-munich", text: body },
      { id: "doc-other", text: "Redis cache stampede protection notes" },
    ]);
    const hits = index.search("München".normalize("NFC"), 2);
    assert.ok(hits.length > 0, "no hits for an NFC query over an NFD document");
    assert.equal(hits[0]!.id, "doc-munich");
    assert.ok(hits[0]!.score > 0);
  });

  it("ascii behavior is unchanged", () => {
    assert.deepEqual(contentTokens("Redis cache stampede"), ["redi", "cache", "stampede"]);
  });
});

/**
 * A citation snippet is quoted into the UI, so a cut through the middle of a
 * surrogate pair is visible: the lone half renders as U+FFFD and serialises as
 * an unpaired escape. Chunks from READMEs and issue text hit this often, since
 * emoji are ordinary there.
 */
describe("snippet boundaries", () => {
  const lone = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

  it("never ends on half an emoji", () => {
    const text = "a".repeat(278) + "😀 the rest of the passage";
    const s = snippet(text, 280);
    assert.equal(lone.test(s), false, `lone surrogate in ${JSON.stringify(s.slice(-4))}`);
    assert.ok(s.endsWith("…"), JSON.stringify(s.slice(-4)));
    assert.ok(s.length <= 280);
  });

  it("keeps a short passage whole", () => {
    assert.equal(snippet("  Redis  cache   stampede "), "Redis cache stampede");
  });

  it("still fills the budget when the cut lands inside a run of emoji", () => {
    assert.equal(snippet("😀".repeat(200), 9), "😀😀😀😀…");
  });
});
