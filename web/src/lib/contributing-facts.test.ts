import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ruleAsked, ruleOf, type Rule } from "./contributing-facts";

// The sentences are from real guides: Django, cJSON, Grin, Vite, Scrapy, pytest, Zulip, tokio, blockscout and multus-cni, read on 25 December 2026.
const guide = (text: string, path = "CONTRIBUTING.md") => [{ path, text }];
const says = (rule: Rule, text: string, path?: string) => { const f = ruleOf(guide(text, path), undefined, rule); return f.quotes[0]?.text ?? null; };

describe("which rule a question is about", () => {
  const cases: Array<[string, Rule | null]> = [
    ["Which branch should I open my pull request against?", "branch"], ["what branch do i target?", "branch"], ["Where do I send my PR?", "branch"],
    ["Do I need to sign a CLA?", "agreement"], ["is there a DCO", "agreement"], ["Do I need to sign off my commits?", "agreement"],
    ["Can I use AI to write my pull request?", "ai"], ["Are AI-generated contributions allowed?", "ai"], ["Is Copilot allowed for PRs?", "ai"],
    ["How do I run the linter?", "lint"], ["How do I format my code?", "lint"], ["How do I run a single test?", "oneTest"], ["how to run only one test file", "oneTest"],
    ["Do I need to ask before I start working on an issue?", "permission"], ["Do I need to add a changelog entry?", "changelog"], ["Where can I ask questions?", "help"], ["Is there a Discord?", "help"],
    // About the software, not about contributing to it.
    ["Can I use Claude with this?", null], ["Does it support OpenAI models?", null], ["What's new in the latest version?", null], ["How do I run the tests?", null],
    ["How do I create a branch with the API?", null], ["Where can I set the ask timeout option?", null], ["How do I use the format function?", null], ["Is it signed?", null], ["How do I contribute?", null],
  ];
  for (const [q, rule] of cases) it(q, () => assert.equal(ruleAsked(q), rule));
});

describe("which branch", () => {
  it("names it, however the guide says it", () => {
    assert.match(says("branch", "All changes should first be submitted against the `staging` branch and follow the PR rules below.")!, /staging/);
    assert.match(says("branch", "1. Fork the repo and create your branch from `master`.")!, /master/);
    assert.match(says("branch", "- [ ] This PR targets the `main` branch.", ".github/pull_request_template.md")!, /main/);
  });
  it("gives both halves when fixes and features go to different branches", () => {
    const said = says("branch", "The `master` branch is reserved for the latest release, so only make pull requests to the `master` branch for small bug fixes. In all other cases, please make a pull request to the `develop` branch.")!;
    assert.match(said, /master[\s\S]*develop/);
  });
  it("isn't fooled by the verb, or by how releases are cut", () => {
    assert.equal(says("branch", "To develop locally, fork the repository and clone it."), null);
    assert.equal(says("branch", "## Releasing\n\nCut minor release branches from the `main` branch."), null);
  });
});

describe("the other rules", () => {
  it("reads a sentence that is wrapped over several lines, and says where it starts", () => {
    const f = ruleOf(guide("# Guide\n\n## CLA\n\nContributions to this project must be accompanied by a Contributor License\nAgreement. You keep your copyright."), undefined, "agreement");
    assert.equal(f.quotes[0]!.text, "Contributions to this project must be accompanied by a Contributor License Agreement.");
    assert.deepEqual([f.path, f.lines], ["CONTRIBUTING.md", [5]]);
  });
  it("knows a sign-off line from a reviewer signing off", () => {
    assert.match(says("agreement", "In order to get a clear contribution chain of trust we use the [signed-off-by language](https://x.org).")!, /signed-off-by language/);
    assert.equal(says("agreement", "Some contributors may sign off on the Pull Request right away, others may have more detailed comments."), null);
  });
  it("finds the AI policy, also when it's only in the pull request form", () => {
    assert.match(says("ai", "**Do not submit an AI-generated PR you haven't personally understood and\ntested**, as this wastes maintainers' time.")!, /Do not submit/);
    assert.match(says("ai", "- [ ] **No AI tools were used** in preparing this PR.\n- [ ] **If AI tools were used**, I have disclosed which ones.", ".github/pull_request_template.md")!, /disclosed/);
    assert.equal(says("ai", "Set the AI model and API key before running the server."), null);
  });
  it("says when you needn't ask, and when you should", () => {
    assert.match(says("permission", "> You do not need to ask for permission to work on an open issue.")!, /do not need to ask/);
    assert.match(says("permission", "- Make sure to open an issue as a [bug/issue](https://x.org) before writing your code!")!, /open an issue/);
    assert.equal(says("permission", "Before you create a new Issue:"), null);
  });
  it("knows Stack Overflow from a stack overflow", () => {
    assert.match(says("help", "Please ask the question on Stack Overflow using the tag `x`.")!, /Stack Overflow/);
    assert.equal(says("help", "Nesting too deeply would help cause a stack overflow."), null);
  });
  it("gives the linter's command from the guide, then from the project's own files", () => {
    assert.equal(says("lint", "Run it locally beforehand:\n\n```sh\nmake lint\n```"), "make lint");
    const f = ruleOf(guide("# Hi"), { files: [{ path: "package.json", text: '{\n "scripts": {\n  "lint": "eslint ."\n }\n}' }], tree: [{ path: "pnpm-lock.yaml" }] }, "lint");
    assert.deepEqual([f.quotes[0]!.text, f.path, f.lines], ["pnpm lint", "package.json", [3]]);
  });
  it("shows how the project's test tool runs one test, and says the docs didn't", () => {
    const f = ruleOf(guide("# Hi"), { files: [], tree: [{ path: "go.mod" }] }, "oneTest");
    assert.match(f.quotes[0]!.text, /go test .* -run TestName/);
    assert.match(f.note!, /docs don't show it/);
  });
});

describe("when nothing is written down", () => {
  const rules: Rule[] = ["branch", "agreement", "ai", "permission", "changelog", "help", "lint", "oneTest"];
  it("says so, quotes nothing, and says what to do instead", () => {
    for (const rule of rules) { const f = ruleOf(guide("# Tool\n\nA small tool.", "README.md"), undefined, rule); assert.deepEqual(f.quotes, [], rule); assert.match(f.note!, /^It has no contribution guide, and nothing in its README .+\.$/, rule); }
  });
  it("points to a guide that lives somewhere else", () => {
    assert.match(ruleOf(guide("Read the [Contributor Guide](https://github.com/kserve/community/blob/main/contribution.md)."), undefined, "ai").note!, /somewhere else, and may say: https:\/\/github\.com\/kserve/);
  });
});
