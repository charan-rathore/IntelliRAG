/** What running the finder on twenty well-known projects got wrong, on 31 December 2026. Each one is the project's own text. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { testCommandIn } from "../contributing-facts.ts";
import { isCodePath } from "./issue-scout.ts";
import { guessTestCommand, trackerIn } from "./issue-scout-run.ts";
import { answerOf, landedByHand, type Welcome } from "./welcome.ts";

const guide = (text: string, guess: string | null = null) => testCommandIn([{ path: "CONTRIBUTING.md", text: "```\n" + text + "\n```" }], guess);

describe("the command that runs the tests", () => {
  it("isn't one part of them", () => {
    assert.equal(guide("tox r -e stress", "pytest"), null); // Click
    assert.equal(guide("tox r -e py3.13", "pytest"), "tox r -e py3.13");
    assert.equal(guide("make test WHAT=./pkg/kubelet GOFLAGS=-v", "go test ./..."), "make test"); // Kubernetes
    assert.equal(guide("make test"), "make test");
  });
  it("can be typed as it is", () => {
    assert.equal(guide("vitest", "pnpm test"), null); // Vue
    assert.equal(guide("npx vitest"), "npx vitest");
  });
  it("is the project's own where it has one", () => {
    assert.equal(guessTestCommand(["tests/runtests.py", "pyproject.toml", "tests/test_a.py", "django/a.py"], null), "python tests/runtests.py");
    assert.equal(guessTestCommand(["x.py", "Cargo.toml", "compiler/a.rs"], null), "./x test");
    assert.equal(guessTestCommand(["src/all.bash", "src/make.bash", "src/fmt/print.go"], null), "cd src && ./all.bash");
    assert.equal(guessTestCommand(["go.mod", "a.go"], null), "go test ./...");
  });
});

describe("a project that closes a pull request to take it", () => {
  const none: Welcome = { outside: 198, merged: 0, people: 0, hours: null, waiting: 122, mood: "shut", say: "None of the 198…", record: null };
  const said = { go: "fmt: clarify pointers\n\nChange-Id: I1\nGitHub-Pull-Request: golang/go#84280", spark: "[SPARK-1] Fix\n\nCloses #62007 from ericm-db/x.\n\nAuthored-by: E", torch: "Fix overflow (#211181)\n\nPull Request resolved: https://github.com/pytorch/pytorch/pull/211181" };
  it("isn't said to turn everybody away", () => {
    for (const [name, message] of Object.entries(said)) {
      const w = landedByHand(none, Array.from({ length: 100 }, (_, i) => (i < 40 ? message : "x")));
      assert.equal(w.byHand, 40, name); assert.equal(answerOf(w), "Yes, in its own way.", name); assert.doesNotMatch(w.say, /None/);
    }
  });
  it("needs more than a stray line", () => {
    assert.equal(landedByHand(none, ["Closes #12", said.go, "Merge pull request #4 from a/b"]), none);
    assert.equal(answerOf(none), "Not lately.");
  });
});

describe("a project whose issues are somewhere else", () => {
  it("points there", () => {
    assert.equal(trackerIn(["see [the ticket tracker](https://code.djangoproject.com/newticket)."], "django/django"), "https://code.djangoproject.com/newticket");
    assert.equal(trackerIn(["Report at https://github.com/o/r/pulls", "https://img.shields.io/issues.svg"], "o/r"), null);
  });
});

it("a library kept in the repo isn't where the bug is", () => {
  assert.equal(isCodePath("smoke-test/web/src/main/resources/static/js/jquery-1.7.2.js"), false);
  assert.equal(isCodePath("core/src/main/java/a/B.java"), true);
});

it("only says what somebody asked for is in the title when it is", async () => {
  const { rankIssues } = await import("./issue-scout.ts");
  const issue = (title: string, labels: string[] = [], body = "") => ({ number: 1, title, body, url: "u", labels, comments: 0, createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-10T00:00:00Z", assignees: [], author: "a" });
  const said = (i: ReturnType<typeof issue>, likes: string) => rankIssues([i], null, {}, undefined, false, likes)[0]!.reasons.filter((r) => r.about === "fit").map((r) => r.text).join(" ");
  assert.equal(said(issue('ArrowKeyError "A type extension with name pandas.period already defined"', ["Bug"]), "typing"), "");
  assert.match(said(issue("Series.map has the wrong type hint"), "typing"), /“typing”, and its title/);
  const both = said(issue("Wrong docs for clip", [], "I was testing it"), "docs, testing"); assert.match(both, /“docs”, and its title/); assert.doesNotMatch(both, /“testing”/);
});
it("asks GitHub a few things at a time, and every one gets its turn", async () => {
  const { githubApi } = await import("./github.ts"), real = globalThis.fetch; let now = 0, most = 0;
  globalThis.fetch = (async () => { most = Math.max(most, ++now); await new Promise((r) => setTimeout(r, 2)); now--; return now % 3 ? Response.json(1) : new Response("", { status: 404 }); }) as typeof fetch;
  try { const all = await Promise.allSettled(Array.from({ length: 90 }, (_, i) => githubApi(`/x/${i}`))); assert.equal(all.length, 90); assert.ok(most <= 24, String(most)); await githubApi("/last").catch(() => 0); } finally { globalThis.fetch = real; }
});
