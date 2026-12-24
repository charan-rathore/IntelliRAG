import assert from "node:assert/strict";
import test from "node:test";
import { asMarkdown, askRepo, docsWorthReading, type Library } from "./ask-repo";

const rst = "=======\nMy Tool\n=======\n\n.. image:: https://ci/badge.svg\n   :target: https://ci\n\nMy Tool counts words in a file.\n\nInstalling\n----------\n\nRun ``pip install my-tool``.\n\nSkipping files\n--------------\n\nUse :option:`--skip` to leave a file out of\nthe count when it is generated.\n";
const lib: Library = { repo: "a/my-tool", left: 0, docs: [
  { path: "README.rst", text: rst },
  { path: "docs/proxy.md", text: "# Middleware\n\nIf a proxy is set up for the server, the server binds the proxy to the server.\n\n## Proxy\n\nSet `proxy` in the config to forward requests from the dev server.\n" },
] };

test("reStructuredText keeps its line numbers while its titles become titles", () => {
  const md = asMarkdown("README.rst", rst).split("\n");
  assert.equal(md.length, rst.split("\n").length);
  assert.equal(md[1], "# My Tool"); assert.equal(md[4], ""); assert.equal(md[5], ""); assert.equal(md[9], "## Installing"); assert.match(md[17]!, /`--skip`/);
  assert.equal(asMarkdown("a.md", rst), rst);
});
test("an answer names its file and the lines it is on, even when the sentence wraps", () => {
  const a = askRepo(lib, "how do I skip generated files?");
  assert.equal(a.path, "README.rst"); assert.deepEqual(a.lines, [18, 19]);
});
test("the section named after the question beats one that repeats its words", () => {
  const a = askRepo(lib, "how do I set up a proxy for the dev server?");
  assert.equal(a.path, "docs/proxy.md"); assert.equal(a.lines[0], 7);
});
test("installing is answered with this project's own command", () => {
  const two: Library = { ...lib, docs: [{ path: "README.md", text: "# My tool\n\n```\npip install redis\n```\n" }, { path: "docs/install.md", text: "## Install\n\n```\npip install my-tool\n```\n" }] };
  assert.deepEqual(askRepo(two, "how do I install it?").quotes.map((q) => q.text), ["pip install my-tool"]);
});
test("a version or a thing no page mentions is a no", () => {
  assert.deepEqual([askRepo(lib, "does it support python 3.13?").outcome, askRepo(lib, "does it support python 3.13?").absent], ["refused", ["3.13"]]);
  assert.equal(askRepo(lib, "does it support kubernetes?").outcome, "refused");
});
test("guides are read before the rest, and release notes, translations and tests are not", () => {
  assert.deepEqual(docsWorthReading(["docs/z.md", "README.md", "CHANGELOG.md", "docs/guide/start.md", "docs/zh/start.md", "tests/a.md", "CONTRIBUTING.md", "doc/en/announce/release-2.0.rst", "src/a.ts", "README.zh-CN.md", "docs/blog/x.md"].map((path) => ({ path }))), ["README.md", "CONTRIBUTING.md", "docs/guide/start.md", "docs/z.md"]);
});

const only = (text: string, path = "README.md"): Library => ({ repo: "a/tool", left: 0, docs: [{ path, text: `${text}\n\n## Other\n\nThe tool reads files from a folder and prints a report.\n` }] });
test("an options table answers what a flag does", () => {
  const table = only("# Tool\n\n## Options\n\n| Flag | Meaning |\n| --- | --- |\n| `--jobs` | How many jobs run in parallel |\n| `--port` | Port the server listens on |");
  for (const q of ["which flag sets the port?", "what does --port do?"]) { const a = askRepo(table, q); assert.deepEqual([a.outcome, a.quotes[0]?.text, a.lines], ["found", "`--port`: Port the server listens on", [8]], q); }
});
test("a sentence the docs say twice is opened where it answered", () => {
  const twice = only("# Tool\n\n## Decisions\n\nExample response:\n\nA decision is a yes or a no.\n\n## Proxies\n\nThe proxy forwards requests to the server.\n\nExample response:\n");
  assert.ok(askRepo(twice, "what does the proxy forward?").lines.every((n) => n > 8));
});
test("a code listing in reStructuredText is never the answer, and keeps its lines", () => {
  const rst = "Tool\n====\n\nTimeouts\n--------\n\nSet the timeout like this:\n\n.. code-block:: sh\n\n    tool --timeout 5\n\nThe timeout is in seconds.\n";
  assert.equal(asMarkdown("a.rst", rst).split("\n").length, rst.split("\n").length);
  assert.doesNotMatch(askRepo(only(rst, "docs/a.rst"), "how do I set a timeout?").quotes.map((q) => q.text).join(), /code-block/);
});
test("a licence of three letters still opens its line", () => {
  assert.deepEqual(askRepo(only("# Tool\n\n## License\n\n[MIT](LICENSE)"), "what license is it under?").lines, [5]);
});
test("a question about a language the project never mentions is a no, however it's typed", () => {
  for (const q of ["Which Python version do I need?", "which python version do i need?"]) assert.equal(askRepo(only("# Tool\n\n## Versions\n\nYou need the latest version of the tool."), q).outcome, "refused", q);
});

test("a version must match whole components starting at the major number", () => {
  const versions = only("# Tool\n\n## Python support\n\nThis tool supports Python 3.13.10 on Windows and Linux.");
  for (const v of ["3.1", "3.13.1", "13.10", "v3.1"]) {
    const answer = askRepo(versions, `Does it support Python ${v}?`);
    assert.equal(answer.outcome, "refused", v);
    assert.deepEqual(answer.absent, [v.replace(/^v/, "")]);
    assert.deepEqual(answer.lines, []);
    assert.deepEqual(answer.quotes, []);
  }
  for (const v of ["3.13", "3.13.10"]) {
    const answer = askRepo(versions, `Does it support Python ${v}?`);
    assert.equal(answer.outcome, "found", v);
    assert.deepEqual(answer.lines, [5]);
  }
});
