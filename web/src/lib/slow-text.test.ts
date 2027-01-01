import assert from "node:assert/strict";
import { test } from "node:test";
import { askRepo } from "./ask-repo";
import { calm, calmPost } from "./calm";
import { claimingOf, gateOf, ruleOf, RUNS, testCommandIn, WHOLE } from "./contributing-facts";
import { closes } from "./pr-review-run";
import { DefinitionIndex } from "./rag/dev-entities";
import { BUILDS, LICENCE_FILE } from "./project-facts";
import { BACK } from "./rag/plain-question";
import { devEntities } from "./rag/dev-entities";
import { order } from "./whose-turn";
import { issuesFixedBy, issuesNamedBy, leadsFromCode, rankIssues, triedOn } from "./rag/issue-scout";

/**
 * Anybody can write an issue or a README, and anybody can ask us to read it. On 31 December 2026 an issue of sixty
 * thousand spaces held the server for nine seconds, and one of nothing but opening comments never finished.
 */
const N = 60_000, of = (s: string) => s.repeat(Math.ceil(N / s.length));
const NASTY = { spaces: of(" ") + "x", ticks: of("`"), brackets: of("["), links: of("[a]("), angles: of("<"), letters: of("a"), digits: of("1"), lines: of("\n") + "x", gaps: of("\n \n"), returns: of("\r"), comments: of("<!--\n"), numbered: Array.from({ length: 8_000 }, (_, i) => `<!--${i}`).join("\n"), fences: of("```\n"), summaries: of("<summary>"), headings: of("## a\n"), fixes: of("fixes #1 and "), steps: of("Steps to reproduce:\n"), commands: of("$ npm test && ") };

for (const [name, raw] of Object.entries(NASTY)) test(`reads a page of ${name} quickly`, () => {
  const text = calm(raw), post = calmPost(raw), docs = [{ path: "README.md", text: `# X\n\n${text}\n\nRun the tests with \`npm test\`.\n${text}` }, { path: "CONTRIBUTING.md", text }];
  const issue = { number: 1, title: raw.slice(0, 256), body: post, url: "u", labels: [], comments: 1, createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-20T00:00:00Z", assignees: [], commentBodies: [post], commentAuthors: ["x"], commentDates: ["2026-12-20T00:00:00Z"], byMaintainer: [false] };
  const pr = { number: 2, title: "x", html_url: "https://github.com/a/b/pull/2", body: raw }, work: Record<string, () => unknown> = {
    ask: () => askRepo({ repo: "a/b", docs, left: 0 } as never, "How do I run the tests?"),
    rules: () => [gateOf(docs), claimingOf(docs), testCommandIn(docs, null), ruleOf(docs, undefined, "ai")],
    rank: () => rankIssues([issue] as never, null, {}, undefined, false, raw.slice(0, 80)),
    pulls: () => [issuesFixedBy(pr), issuesNamedBy(pr, "a/b"), triedOn([pr]), closes(raw, "a/b")],
    code: () => leadsFromCode({ title: "x", body: post }, [], new DefinitionIndex([{ path: "a.py", text: raw }, { path: "b.ts", text: raw }])),
  };
  for (const [what, run] of Object.entries(work)) { const began = performance.now(); run(); const ms = performance.now() - began; assert.ok(ms < 4_000, `${what} took ${Math.round(ms)} ms`); }
});

test("ordinary text isn't touched, and every line keeps its number", () => {
  const page = `# Título\n\n| a | b |\n| --- | --- |\n\n\tcode   here\n${"=".repeat(80)}\n\n\n\n\n\nend`;
  assert.equal(calm(page), page);
  assert.equal(calm(NASTY.gaps).split("\n").length, NASTY.gaps.split("\n").length);
  assert.equal(calmPost("a\n\n\n\n\n\n\nb"), "a\n\n\n\nb"); assert.equal(calmPost(null), "");
});

test("a short line can't take for ever either", () => {
  // Each of these used to double the work with every repeat: thirty was minutes, forty was never.
  const n = 40, x = (s: string) => s.repeat(n), began = performance.now();
  RUNS.test(`H${x('="" N="" N')}=""T`); WHOLE(`-==\u3000${x("\u3000A==\u3042\u3000")}\u3000A=`); LICENCE_FILE.test(`COPYING-N${x("-O")}\u3042`); BUILDS.test(`make --${x(" -( -=")}\n`); BACK.test(`\n ${x("THX,\n")}N`); BACK.test(`${x("THX\n\n")}N`);
  devEntities(`A0A${x("A")}Aa_\u3042AaA`); gateOf([{ path: "CONTRIBUTING.md", text: `# X\n\nBefore you do, OPEN A${x("N A NEW A")}N` }]);
  assert.equal(order(`/${x("A\u3000/")}\nA`), false);
  assert.ok(performance.now() - began < 3_000);
});
test("and they still read what they read before", () => {
  for (const c of ["CI=1 npm test", 'FLAGS="-x -y" pytest', "cd web && pnpm test", "uv run pytest"]) assert.ok(RUNS.test(c), c);
  assert.equal(WHOLE("V=1 make test FOO=bar X="), "V=1 make test");
  for (const f of ["LICENSE", "LICENSE.md", "LICENSE-MIT", "licence-apache-2.0.txt", "COPYING"]) assert.ok(LICENCE_FILE.test(f), f);
  assert.ok(!LICENCE_FILE.test("LICENSE-")); assert.ok(BUILDS.test("make -j 8 all") && BUILDS.test("make -C src -j8") && !BUILDS.test("make -C docs html"));
  assert.equal("How do I run it, thanks, please!".replace(BACK, ""), "How do I run it");
  assert.deepEqual(devEntities("RidgeClassifierCV and DataFrame, not Plain").symbols, ["RidgeClassifierCV", "DataFrame"]);
  assert.equal(order("/lgtm\n\n/rerun-failed now"), true); assert.equal(order(" \n"), false);
});
