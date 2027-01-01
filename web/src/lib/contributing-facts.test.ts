import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { barredBy, claimingOf, gateOf, labelRule, ruleAsked, ruleOf, type Rule } from "./contributing-facts";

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

describe("rules that get a pull request closed", () => {
  // Real guides, read on 26 December 2026. Each of these used to be answered with "one short comment on the issue is enough".
  const gate = (text: string, path?: string) => gateOf(guide(text, path));
  it("says when a project takes no pull requests at all (tldraw)", () => {
    const text = "# Contributing\n\nWe are **not accepting contributions** to [tldraw](https://github.com/tldraw/tldraw) at this time. Pull requests are turned off for this repository.";
    assert.equal(gate(text)!.kind, "shut");
    const f = ruleOf(guide(text), undefined, "permission");
    assert.match(f.quotes[0]!.text, /not accepting contributions/); assert.match(f.note!, /not a pull request/); assert.deepEqual(f.lines, [3]);
  });
  it("quotes the step that was skipped, not only that it gets closed (mem0, transformers)", () => {
    const mem0 = gate("Every pull request must link to an issue using `Closes #<issue-number>`, and that\nissue must carry the `accepted` label. A maintainer applies `accepted` once we\nagree the change is one we want.\n\nPull requests that don't link an accepted issue are closed automatically by the\nPR Gate.")!;
    assert.match(mem0.text, /must carry the `accepted` label\. Pull requests that don't link/); assert.deepEqual(mem0.lines, [1, 5]);
    assert.match(gate("Other people's issues aren't open for PRs unless a maintainer has said so. PRs that link an issue you can't work on will be closed.")!.text, /^Other people's/);
  });
  it("knows being vouched for, and a label that means wait (Ghostty, Kyverno, TypeScript)", () => {
    for (const t of ["If you aren't vouched, any pull requests you open will be\nautomatically closed.", "A PR that links an issue with a `triage` or `triage:*` label is closed automatically.", "Issues without assigned Milestones are not accepting PRs; these PRs will be automatically closed."]) assert.equal(gate(t)?.kind, "step", t);
  });
  // Vitess and Jaeger, read on 1 January 2027. Both used to come back as "no rule found".
  const jaeger = "Every pull request must be linked to the issue it addresses.\n\nThe linked issue must be open and carry the `help wanted` label, which a\nmaintainer applies when the project is ready to accept a contribution for that\nissue.";
  it("says who may send one, when everyone else is turned away (Vitess)", () => {
    const g = gate("So we now only accept pull requests from people that a maintainer has vouched for. They are listed in\n[.github/VOUCHED.td](.github/VOUCHED.td). Pull requests from anyone else are closed automatically. Anyone can open issues.")!;
    assert.equal(g.kind, "step"); assert.match(g.text, /vouched for\. Pull requests from anyone else are closed/);
  });
  it("finds the label an issue has to carry, in a guide of another name (Jaeger)", () => {
    const g = gate(jaeger, "CONTRIBUTING_GUIDELINES.md")!; assert.match(g.text, /must be open and carry the `help wanted` label/); assert.deepEqual(g.lines, [3]);
    const rule = labelRule(g), why = barredBy(rule, ["bug"], ["bug", "help wanted"])!;
    assert.match(why, /doesn't have the help wanted label yet, and this project only takes/); assert.doesNotMatch(why, /closes/);
    assert.equal(barredBy(rule, ["help wanted"], ["help wanted"]), undefined);
  });
  it("quotes the sentence that says it's closed, not the link to what to do instead (Microsoft's agent-framework)", () => {
    const g = gate("> [!IMPORTANT]\n> Opening pull requests is temporarily disabled in this repository for\n> contributors without write access. Issues are open, and you can still\n> contribute by filing issues. See [Contributing While Pull Requests Are Disabled](#x)\n> for the current workflow, and the repository update for background.")!;
    assert.equal(g.kind, "shut"); assert.match(g.text, /^Opening pull requests is temporarily disabled/);
  });
  it("isn't alarmed by labels a maintainer has to keep tidy", () => {
    for (const t of ["Every issue must have a label.", "An issue must have the `area/docs` label to show up on the board."]) assert.equal(gate(t), null, t);
  });
  it("reads the box you have to tick (pydantic)", () => {
    assert.match(says("permission", "* [ ] I have read the [contributing guide](https://x.org) and I am assigned to the issue I am closing.", ".github/PULL_REQUEST_TEMPLATE.md")!, /assigned to the issue/);
  });
  it("isn't alarmed by ordinary closing, or by one branch being closed (scikit-learn, OpenCV, Grafana)", () => {
    for (const t of ["Please use keywords (e.g., Fixes) to create link to the issues or pull requests you resolved, so that they will automatically be closed when your pull request is merged.", "Since 8 December 2026, `4.x` no longer accepts new patches or pull requests, apart from backports a maintainer has asked for.", "We do not currently accept contributions for translations.", "If there is no response within two weeks, the issue or PR will be closed.", "Issues labeled stale are closed automatically with their PRs."]) assert.equal(gate(t), null, t);
  });
  it("hears the question however it's put", () => {
    for (const q of ["Do they accept contributions?", "Will my pull request be closed?", "Why was my PR closed?", "Are they open to outside contributions?"]) assert.equal(ruleAsked(q), "permission", q);
    for (const q of ["Does it accept environment variables?", "Why was my connection closed?", "How do I close an issue?"]) assert.equal(ruleAsked(q), null, q);
  });
});

describe("AI rules that are easy to miss", () => {
  it("quotes the rule that gets a pull request closed before the one about disclosing", () => {
    const f = ruleOf([{ path: "AI_POLICY.md", text: "# AI Usage Policy\n\n- **All AI usage in any form must be disclosed.** You must state the tool.\n- **Pull requests created in any way by AI can only be for accepted issues.** Drive-by pull requests will be closed." }], undefined, "ai");
    assert.match(f.quotes[0]!.text, /only be for accepted issues/);
  });
  it("reads a policy page of its own, not the line that links to it (Ghostty)", () => {
    const f = ruleOf([{ path: "CONTRIBUTING.md", text: "## AI\n\nPlease see the AI Usage Policy." }, { path: "AI_POLICY.md", text: "# AI Usage Policy\n\n- **All AI usage in any form must be disclosed.** You must state the tool.\n- If you're new, don't use AI, and we'll help you." }], undefined, "ai");
    assert.equal(f.path, "AI_POLICY.md"); assert.match(f.quotes[0]!.text, /must be disclosed/);
  });
  it("counts a heading that is the rule (copyparty)", () => { assert.match(says("ai", "# do not use AI / LLM when writing code\n\ncopyparty is human-written software!")!, /do not use AI/); });
  it("never quotes an item from a don't list without the don't (transformers)", () => {
    assert.match(says("ai", "Please **DO NOT**:\n- Ask a code agent to search the codebase for bugs or missing features.\n- Post long reviews.")!, /DO NOT\*\*: Ask a code agent/);
  });
});

describe("a rule about labels", () => {
  const ruleIn = (text: string) => labelRule(gateOf([{ path: "CONTRIBUTING.md", text }]));
  const kyverno = "A PR that links an issue with a `triage` or `triage:*` label is closed automatically.";
  const mem0 = "Every pull request must link to an issue using `Closes #<issue-number>`, and that\nissue must carry the `accepted` label. A maintainer applies `accepted` once we\nagree the change is one we want.\n\nPull requests that don't link an accepted issue are closed automatically by the\nPR Gate.";
  it("keeps issues a pull request would be closed for out of the picks (Kyverno)", () => {
    const rule = ruleIn(kyverno), all = ["bug", "triage", "triage:needs-repro", "type:cli"];
    assert.match(barredBy(rule, ["bug", "triage:needs-repro"], all)!, /Labelled triage:needs-repro, and this project closes/);
    assert.match(barredBy(rule, ["triage"], all)!, /Labelled triage/);
    assert.equal(barredBy(rule, ["bug", "type:cli"], all), undefined);
  });
  it("wants the label an issue must have (mem0), unless no issue has it", () => {
    const rule = ruleIn(mem0);
    assert.match(barredBy(rule, ["bug"], ["bug", "accepted"])!, /doesn't have the accepted label yet/);
    assert.equal(barredBy(rule, ["bug", "accepted"], ["bug", "accepted"]), undefined);
    assert.equal(barredBy(rule, ["bug"], ["bug"]), undefined);
  });
  it("bars nothing when the rule isn't about a label", () => {
    // inspect_ai: every issue there looked free, and a pull request for most of them would have been closed.
    const linked = ruleIn("PRs that aren't linked to an accepted issue are closed automatically, with a comment explaining the available paths; if a linked issue is later accepted, reopen the PR and it will pass.");
    assert.match(barredBy(linked, ["bug", "deferred"], ["bug", "deferred", "accepted"])!, /doesn't have the accepted label yet/);
    assert.equal(barredBy(linked, ["bug", "accepted"], ["bug", "deferred", "accepted"]), undefined);
    assert.equal(barredBy(ruleIn("Pull requests that are not linked to an existing issue will be closed."), ["bug"], ["bug", "existing"]), undefined);
    for (const t of ["If you aren't vouched, any pull requests you open will be automatically closed.", "Pull requests without a linked issue will be closed.", "PRs for issues without the right label will be closed."]) assert.equal(barredBy(ruleIn(t), ["bug"], ["bug", "right", "linked"]), undefined);
  });
});

it("the rules /review offers maintainers are the ones a newcomer is shown", async () => {
  const page = await import("node:fs/promises").then((fs) => fs.readFile(new URL("../routes/review.tsx", import.meta.url), "utf8"));
  const text = /const RULES = `([^`]+)`/.exec(page)![1]!;
  const { rules } = claimingOf([{ path: "CONTRIBUTING.md", text: `# Contributing\n\n${text}\n` }]);
  assert.match(rules.map((r) => r.text).join(" "), /One open pull request at a time/);
  assert.match(rules.map((r) => r.text).join(" "), /in your own words/);
});
