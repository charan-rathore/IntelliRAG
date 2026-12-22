import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { TRAIL } from "../components/landing/issue-data";
import { TRIED } from "../components/landing/tried-data";
import { buildIssueTrail, markLine, type IssueFixture } from "./landing-issue";

const fixture = JSON.parse(fs.readFileSync(new URL("./fixtures/pytest-8317.json", import.meta.url), "utf8")) as IssueFixture;

test("the page shows what Issue Scout says today (npx tsx scripts/landing-issue.ts --write)", () => {
  assert.deepEqual(TRAIL, JSON.parse(JSON.stringify(buildIssueTrail(fixture))));
});

test("the ending is true: the merged fix touched the first lead and the suggested test file", () => {
  const changed = fixture.fix.changed.map((c) => c.path);
  assert.ok(changed.includes(TRAIL.leads[0]!.path));
  assert.ok(changed.includes(TRAIL.testFile!));
});

test("marking a line never changes what the reporter wrote", () => {
  const line = "Windows 10 with pytest 6.2.2";
  const pieces = markLine(line, [{ text: "Windows 10", step: "read" }, { text: "pytest 6.2.2", step: "read" }, { text: "10 with", step: "locate" }]);
  assert.equal(pieces.map((p) => p.text).join(""), line);
  assert.deepEqual(pieces.filter((p) => p.marks.length === 2).map((p) => p.text), ["10"]);
});

test("every failed experiment on the page still reads the same in its write-up", () => {
  for (const t of TRIED) {
    const doc = fs.readFileSync(new URL(`../../../${t.doc}`, import.meta.url), "utf8");
    for (const n of [t.before, t.after]) assert.ok(doc.includes(String(n)), `${t.idea}: ${n} is not in ${t.doc}`);
    assert.ok(t.after < t.before, t.idea);
  }
});
