import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { askRepo, type Library } from "./ask-repo";

// What a newcomer asked ten CNCF projects on 26 December 2026, and got wrong or nothing. The lines are the projects' own.
const code = (path: string, size = 5000) => ({ path, size });
function repo(name: string, files: Record<string, string>, others: string[] = []): Library {
  const all = Object.entries(files).map(([path, text]) => ({ path, text }));
  const docs = all.filter((f) => /\.(?:md|rst)$/i.test(f.path));
  return { repo: name, docs, project: { repo: name, files: all.filter((f) => !docs.includes(f)), tree: [...all.map((f) => ({ path: f.path, size: f.text.length })), ...others.map((p) => code(p))] } } as unknown as Library;
}
const said = (lib: Library, q: string) => askRepo(lib, q).quotes[0]?.text ?? null;
const GO = { "go.mod": "module example.com/x\n\ngo 1.26\n" }, README = "# X\n\nX runs things on a cluster.\n";

describe("a wrong no is worse than none", () => {
  it("sees a sign-off rule written as a step (HAMi)", () => {
    const lib = repo("Project-HAMi/HAMi", { "README.md": README, "CONTRIBUTING.md": "# Contributing\n\n## Workflow\n\n- Create a topic branch from where you want to base the contribution (usually master)\n- Make commits of logical units, signed off with `git commit -s` (the DCO check fails without a `Signed-off-by` trailer)\n- Push changes in your topic branch\n", ...GO });
    assert.match(said(lib, "do i need to sign the CLA or DCO?")!, /signed off with `?git commit -s/);
  });
});

describe("one test", () => {
  const ONE = "how do i run a single test?";
  it("goes by the language when the suite runs through make (HAMi, Kyverno, Kruise, Volcano, KubeEdge)", () => {
    assert.equal(said(repo("a/b", { "README.md": README, Makefile: "test:\n\tgo test ./...\n", ...GO }, ["cmd/main.go"]), ONE), "go test ./path/to/package -run TestName");
    assert.match(said(repo("a/b", { "README.md": README, Makefile: "test:\n\tcargo test\n", "Cargo.toml": "[package]\nname = \"x\"\n" }, ["src/lib.rs"]), ONE)!, /^cargo test/);
  });
  it("still says so when nothing gives the tool away", () => assert.equal(said(repo("a/b", { "README.md": README, Makefile: "test:\n\t./check.sh\n" }), ONE), null));
  it("doesn't call a folder of tests one test (Cloud Custodian)", () => {
    assert.doesNotMatch(said(repo("a/b", { "README.md": README, "CONTRIBUTING.md": "# Contributing\n\n## Testing\n\n```\npytest tools/c7n_azure/tests\n```\n", "pyproject.toml": "[project]\nname = \"x\"\n" }, ["x/a.py"]), ONE)!, /c7n_azure/);
  });
});

describe("the tests", () => {
  const TESTS = "how do i run the tests?";
  it("doesn't take the website's command for the project's (ModelPack modctl)", () => {
    assert.equal(said(repo("modelpack/modctl", { "README.md": `${README}\n## Website\n\nUse \`npm test\` to validate the site and \`npm run build\` to create it.\n`, Makefile: ".PHONY: test\ntest: fmt vet\n\tgo test ./pkg/...\n", ...GO }, ["main.go", "website/package.json"]), TESTS), "make test");
  });
  it("keeps npm where the project is an npm one", () => assert.equal(said(repo("a/b", { "README.md": `${README}\n## Tests\n\nRun \`npm test\`.\n`, "package.json": "{\n \"scripts\": {\n  \"test\": \"vitest\"\n }\n}" }, ["src/a.ts"]), TESTS), "npm test"));
  it("knows a target called unit-test (Volcano)", () => assert.equal(said(repo("volcano-sh/volcano", { "README.md": README, Makefile: "all: vc-scheduler\n\nunit-test:\n\tgo test ./...\n", ".github/workflows/e2e_dra.yml": "jobs:\n  e2e:\n    steps:\n      - run: make e2e-test\n", ...GO }, ["cmd/main.go"]), TESTS), "make unit-test"));
  it("prefers the whole suite to one tool's page (Cloud Custodian)", () => assert.equal(said(repo("cloud-custodian/cloud-custodian", { "README.md": README, "docs/source/oci/testing.rst": "Testing\n=======\n\n.. code-block:: bash\n\n    pytest -n auto -s tools/c7n_oci\n", Makefile: "test:\n\t. $(PWD)/test.env && uv run pytest -n auto\n" }, ["c7n/a.py"]), TESTS), "make test"));
});

describe("building it", () => {
  const BUILD = "how do i build it locally?";
  it("doesn't offer the docs or the images as the build (Cloud Custodian, Volcano)", () => {
    assert.equal(said(repo("volcano-sh/volcano", { "README.md": README, Makefile: "all: vc-scheduler vc-controller-manager\n\nunit-test:\n\tgo test ./...\n", ".github/workflows/e2e_dra.yml": "jobs:\n  e2e:\n    steps:\n      - run: make load-images\n", ...GO }, ["cmd/main.go"]), BUILD), "make all");
    assert.doesNotMatch(said(repo("a/b", { "README.md": README, ".github/workflows/ci.yml": "jobs:\n  a:\n    steps:\n      - run: make sphinx\n      - run: make analyzer-bandit\n", "pyproject.toml": "[project]\nname = \"x\"\n" }, ["x/a.py"]), BUILD) ?? "", /sphinx|bandit/);
  });
  it("gives a command before a sentence that only mentions building (KubeEdge)", () => {
    assert.equal(said(repo("kubeedge/kubeedge", { "README.md": README, "build/README.md": "# Build\n\n## Build cloudcore\n\nRelevant steps and instructions for building and deploying cloudcore with kubernetes\n", Makefile: "all:\n\thack/make-rules/build.sh\n", ...GO }, ["cloud/main.go"]), BUILD), "make all");
  });
  it("has no build for a library that isn't compiled, or has no program in it (openspout, go-cmp)", () => {
    assert.equal(said(repo("openspout/openspout", { "README.md": README, Makefile: "all: csfix static-analysis test\n", "composer.json": "{}" }, ["src/Reader.php"]), BUILD), null);
    assert.equal(said(repo("google/go-cmp", { "README.md": README, ...GO }, ["cmp/compare.go"]), BUILD), null);
  });
  it("gives the program before its container image (Kruise)", () => assert.equal(said(repo("openkruise/kruise", { "README.md": README, "BUILDING.md": "# Building\n\n## Build\n\n```\nmake docker-build\n```\n", Makefile: "build: generate fmt\n\tgo build main.go\n", ...GO }, ["main.go"]), BUILD), "make build"));
  it("knows the usual command when nothing spells it out (Dragonfly client)", () => assert.equal(said(repo("dragonflyoss/client", { "README.md": README, "Cargo.toml": "[workspace]\nmembers = [\"a\"]\n" }, ["a/src/lib.rs"]), BUILD), "cargo build"));
});

describe("where to ask", () => {
  it("knows a support matrix from the Matrix chat (Jaeger)", () => {
    const lib = repo("jaegertracing/jaeger", { "README.md": "# Jaeger\n\n## Support\n\nCI coverage is not the definitive support matrix: it may test only a subset of versions.\n\n## Get in Touch\n\nHave questions, suggestions, bug reports? Reach the project community via these channels:\n\n * [Slack chat room `#jaeger`][slack] (need to join [CNCF Slack][slack-join] for the first time)\n", ...GO });
    assert.match(said(lib, "where can i ask questions?")!, /Slack chat room/);
    assert.match(said(repo("a/b", { "README.md": "# X\n\n## Community\n\nQuestions are welcome in our Matrix room.\n" }), "where can i ask questions?")!, /Matrix room/);
  });
});
