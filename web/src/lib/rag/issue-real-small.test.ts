/** What eight projects of about a thousand stars or fewer taught us. The wording is cut from their real issues. */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { claimsOn, whoHasIt } from "./issue-claims.ts";
import { extractRepro, rankIssues, reporterHasIt, suggestTestFile, waitsFor, type ScoutIssue } from "./issue-scout.ts";
import { parseRepoInput } from "./issue-scout-run.ts";
import { type ClosedPull, welcomeOf } from "./welcome.ts";

const DAY = 86_400_000;
const issue = (over: Partial<ScoutIssue>): ScoutIssue => ({
  number: 1, title: "crash on empty input", body: "", url: "u", labels: ["bug"], comments: 0, createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-20T00:00:00Z", assignees: [], author: "a", ...over,
});

describe("code quoted from the project", () => {
  const quoted = "```python\n# automem/api/graph.py:241-248\nquery = 'MATCH (m) RETURN m LIMIT 100'\n```";
  it("isn't something to run", () => {
    assert.equal(extractRepro(quoted).codeBlocks.length, 0);
    assert.equal(extractRepro("## Root cause\n\n```ts\nif (!actor) return null;\n```").codeBlocks.length, 0);
    assert.equal(extractRepro("### Proposed fix\n\n```ts\nreturn actor ?? null;\n```").codeBlocks.length, 0);
  });
  it("doesn't hide the real one below it", () => {
    assert.match(extractRepro(`${quoted}\n\n## Steps to reproduce\n\n\`\`\`sh\ncurl localhost:8001/graph/neighbors/1\n\`\`\``).codeBlocks[0] ?? "", /curl/);
  });
  it("leaves ordinary snippets alone", () => {
    for (const first of ["import requests", "# test.py", "// see https://example.com:8080/x", "docker run -p 8080:80 nginx", "assert parse('a.py:3') == 3"])
      assert.ok(extractRepro(`This crashes:\n\n\`\`\`\n${first}\nrun()\n\`\`\``).codeBlocks[0], first);
  });
});

describe("a patch in the report", () => {
  it("means its author has the fix", () => {
    assert.match(reporterHasIt("Fix (patch attached, `create_huggingface_dataset.patch`): strip trailing whitespace first.") ?? "", /patch attached/);
    assert.equal(reporterHasIt("A log is attached. The patch release broke it."), null);
  });
});

describe("which test file", () => {
  it("skips shared set-up and reads the folder when the file name says nothing", () => {
    const files = ["src/xargs/mod.rs", "tests/common/mod.rs", "tests/test_find.rs", "tests/test_xargs.rs"];
    assert.equal(suggestTestFile("src/xargs/mod.rs", files), "tests/test_xargs.rs");
    assert.notEqual(suggestTestFile("src/foo/mod.rs", files), "tests/common/mod.rs");
    assert.equal(suggestTestFile("src/index.ts", ["tests/index.test.ts", "tests/src.test.ts"]), "tests/index.test.ts");
    assert.equal(suggestTestFile("src/lib.rs", ["tests/library_test.rs"]), null);
  });
  it("still finds the tests of a file called utils", () => {
    assert.equal(suggestTestFile("src/pkg/utils.py", ["tests/test_utils.py", "tests/utils/__init__.py"]), "tests/test_utils.py");
    assert.equal(suggestTestFile("src/utils/date.ts", ["src/utils/date.test.ts"]), "src/utils/date.test.ts");
  });
});

describe("an issue that waits for something else", () => {
  const body = "PR #746 rewrites this reader, so please start after it merges.";
  it("is held only while that is open", () => {
    assert.match(waitsFor({ number: 1517, body }, new Set([746])) ?? "", /wait for #746/);
    assert.equal(waitsFor({ number: 1517, body }, new Set([12])), null);
    const [held] = rankIssues([issue({ waits: waitsFor({ number: 1, body }, new Set([746]))! })], null, { now: Date.parse("2026-12-27") } as never);
    assert.equal(held!.pickable, false);
  });
  it("reads the usual ways of saying it, and not its own number", () => {
    for (const t of ["Blocked by #746.", "Wait for #746 to land.", "Waiting on PR #746", "#746 replaces this parser, so this will be fixed when #746 is merged."]) assert.ok(waitsFor({ number: 1, body: t }, new Set([746])), t);
    for (const t of ["Follow-up to #746.", "The page waits until the image is merged into the sprite, see #746.", "Blocked by #1", "This was fixed by #746 but came back."]) assert.equal(waitsFor({ number: 1, body: t }, new Set([1, 746])), null, t);
  });
});

describe("a maintainer's offer", () => {
  const now = new Date("2026-12-27T00:00:00Z"), at = "2026-12-25T00:00:00Z";
  const say = (body: string, maintainer = true) => whoHasIt(claimsOn([{ body, author: "boss", at, maintainer }], now));
  it("holds it for that person, and says it's only an offer", () => {
    assert.match(say("@ana Nice find. It is yours if you want it.")?.say ?? "", /offered this to @?ana/);
    assert.match(say("@ana would you like to take this one?")?.say ?? "", /offered/);
  });
  it("needs a maintainer", () => assert.doesNotMatch(say("@ana would you like to take this one?", false)?.say ?? "", /offered/));
  it("says given once they answer", () => assert.match(whoHasIt(claimsOn([{ body: "@ana would you like to take this one?", author: "boss", at, maintainer: true }, { body: "yes, I'll take it", author: "ana", at, maintainer: false }], now))!.say, /gave this to ana/));
});

describe("how it treats newcomers", () => {
  const pull = (n: number, over: Partial<ClosedPull> = {}): ClosedPull => ({ number: n, created_at: "2026-12-01T00:00:00Z", closed_at: "2026-12-01T10:00:00Z", merged_at: "2026-12-01T10:00:00Z", author_association: "CONTRIBUTOR", user: { login: `p${n}`, type: "User" }, ...over });
  const many = (n: number, over?: Partial<ClosedPull>) => Array.from({ length: n }, (_, i) => pull(i + 1, over));
  it("counts outsiders only", () => {
    const w = welcomeOf([...many(6), pull(90, { author_association: "MEMBER" }), pull(91, { user: { login: "dependabot[bot]", type: "Bot" } })], 3)!;
    assert.equal(w.outside, 6);
    assert.equal(w.mood, "good");
    assert.match(w.say, /6 of the last 6 .* from 6 people, half of them within 10 hours\./);
  });
  it("warns about a queue, a closed door and too little to go on", () => {
    assert.match(welcomeOf(many(8), 100)!.say, /Over 100 are waiting/);
    const shut = welcomeOf(many(8, { merged_at: null }), 3)!;
    assert.equal(shut.mood, "shut"); assert.match(shut.say, /None of the last 8/);
    assert.equal(welcomeOf(many(2), 0)!.mood, "few");
    assert.equal(welcomeOf([], 0), null);
  });
  it("copes with a deleted account", () => assert.equal(welcomeOf([pull(1, { user: null })], 0)!.outside, 0));
});

describe("a pasted link", () => {
  it("keeps the number of an issue or a pull request", () => {
    assert.equal(parseRepoInput("https://github.com/o/r/issues/12#issuecomment-3")?.issue, 12);
    assert.equal(parseRepoInput("https://github.com/o/r/pull/7/files")?.issue, 7);
    assert.equal(parseRepoInput("https://github.com/o/r/pulls")?.issue, undefined);
  });
});
