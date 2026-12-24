import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { Proofreader, type Mark } from "./proofread.ts";

/** The cases the Rust tool is held to as well. */
const spec = JSON.parse(readFileSync(new URL("../../../crates/proofread/spec.json", import.meta.url), "utf8")) as { files: Record<string, string>; cases: Array<[string, string, string[]]> };
const check = (answer: string, files = spec.files) => { const p = new Proofreader(answer); for (const [path, text] of Object.entries(files)) if (p.wants(path, text.length)) p.look(path, text); return p.marks(answer); };
const said = (m: Mark) => m.verdict === "found" ? `${m.place.path}${m.place.line ? `:${m.place.line}` : ""}` : m.verdict === "elsewhere" ? `elsewhere ${m.place.path}` : m.verdict === "missing" ? `missing ${m.closest ?? ""}`.trim() : "unsure";

describe("proofread", () => {
  for (const [why, answer, want] of spec.cases) it(why, () => assert.deepEqual(check(answer).map(said), want));
  it("says the same whatever order the files arrive in", () => {
    const back = Object.fromEntries(Object.entries(spec.files).reverse());
    for (const [why, answer, want] of spec.cases) assert.deepEqual(check(answer, back).map(said), want, why);
  });
  it("puts each mark exactly on its words", () => {
    const answer = "Ünïcode first, then ``sleep()`` and\n\n```sh\n  $ npm run build\n```\n";
    const marks = check(answer);
    assert.equal(marks.length, 2);
    for (const m of marks) assert.equal(answer.slice(...m.at), m.text);
  });
});
