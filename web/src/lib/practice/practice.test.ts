import assert from "node:assert/strict";
import { test } from "node:test";
import { BUGS } from "./bugs";
import raw from "./code.json" with { type: "json" };
import { nextBug, numbered, readMarks, talk, type Code } from "./rows";

const code = raw as unknown as Record<string, Code>;

test("every bug has its code, and the answer is a line the real fix changed", () => {
  assert.deepEqual(Object.keys(code), BUGS.map((b) => b.id));
  for (const bug of BUGS) {
    const lines = numbered(bug, code[bug.id]!), before = lines.filter((l) => l.sign !== "+");
    assert.equal(before.at(-1)!.n, bug.to, bug.id);
    // One bug's two halves count: the fix swapped two lines, and git shows only one of them moving. Another's fix sits right above.
    const changed = new Set(lines.flatMap((l, i) => (l.sign === "-" || lines[i - 1]?.sign === "+" || lines[i + 1]?.sign === "+" || lines[i - 1]?.sign === "-") && l.n ? [l.n] : []));
    for (const n of bug.at) assert.ok(changed.has(n) && !talk(lines)[lines.findIndex((l) => l.n === n)], `${bug.id} line ${n} isn't part of the fix`);
    assert.ok(lines.some((l) => l.sign === "+"), bug.id);
    assert.ok(code[bug.id]!.sha.startsWith(bug.sha), bug.id);
  }
});

test("notes on wrong guesses point at lines you can click, and never at the answer", () => {
  for (const bug of BUGS) for (const n of Object.keys(bug.near).map(Number)) {
    assert.ok(!bug.at.includes(n), `${bug.id} line ${n}`);
    const lines = numbered(bug, code[bug.id]!), i = lines.findIndex((l) => l.n === n);
    assert.ok(i >= 0 && !talk(lines)[i], `${bug.id} line ${n} can't be clicked`);
  }
});

test("a line that is named in the hints isn't the first hint's job", () => {
  for (const bug of BUGS) for (const n of bug.at) assert.ok(!bug.hints[0].includes(String(n)), bug.id);
});

test("what is saved in the browser is read safely, and nothing unknown gets through", () => {
  assert.deepEqual(readMarks(null), {});
  assert.deepEqual(readMarks("not json"), {});
  assert.deepEqual(readMarks("null"), {});
  assert.deepEqual(readMarks('{"nope":{"how":"found"},"cobra-2257":{"how":"won"},"cli-2433":{"how":"found","hints":"2"}}'), { "cli-2433": { how: "found", hints: 2, tries: 0 } });
});

test("next goes forward, wraps round, then comes back to the ones that were shown", () => {
  const all = Object.fromEntries(BUGS.map((b) => [b.id, { how: "found" as const, hints: 0, tries: 1 }]));
  assert.equal(nextBug({}, BUGS[0]!.id), BUGS[1]!.id);
  assert.equal(nextBug({}, BUGS.at(-1)!.id), BUGS[0]!.id);
  assert.equal(nextBug(all, BUGS[3]!.id), null);
  assert.equal(nextBug({ ...all, [BUGS[5]!.id]: { how: "shown", hints: 3, tries: 2 } }, BUGS[3]!.id), BUGS[5]!.id);
});
