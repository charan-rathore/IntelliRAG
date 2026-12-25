import assert from "node:assert/strict";
import test from "node:test";
import { askRepo, type Library } from "./ask-repo";
import { definitionsOf, inTheirNames, namesIn } from "./option-names";

const named = (docs: string, q: string) => inTheirNames(q, namesIn(docs));

test("plain words are put in the docs' own spelling", () => {
  const docs = "Set `retryDelay` and `maxRetryDelay`. The class is HTTPClient. A queue has a name.";
  assert.equal(named(docs, "what is the retry delay?"), "what is the retryDelay?");
  assert.equal(named(docs, "what is the max retry delay?"), "what is the maxRetryDelay?");
  assert.equal(named(docs, "how do I name a queue?"), "how do I name a queue?");
});
test("words the docs also write apart are left alone", () => {
  assert.equal(named("Set `logLevel`. The log level can be debug.", "what is the log level?"), "what is the log level?");
  assert.equal(named("`retryDelay` is in ms.", "should I retry? delay is fine"), "should I retry? delay is fine");
});

const docs = [
  { path: "README.md", text: "# Tool\n\nPass --dry-run or -v when unsure, and set retryDelay.\n" },
  { path: "docs/cli.md", text: "# CLI\n\n| Flag | What it does |\n| --- | --- |\n| `-v`, `--verbose` | Print every scan |\n| `-o, --out <file>` | Where to write the report |\n\n## `--dry-run`\n\n- **Type:** `boolean`\n\n```sh\ntool --dry-run\n```\n\nSorts without moving anything.\n\n- `retryDelay` - Milliseconds between two scans\n" },
  { path: "docs/build.md", text: "# Build\n\n- `-o, --optimize`: Make the build smaller\n" },
];
const says = (q: string) => definitionsOf(docs, q).map((d) => `${d.path}:${d.line} ${d.text}`);

test("an option is answered by the line that defines it, not one that mentions it", () => {
  assert.deepEqual(says("What does -v do?"), ["docs/cli.md:5 `-v`, `--verbose`: Print every scan"]);
  assert.deepEqual(says("what is --verbose for"), ["docs/cli.md:5 `-v`, `--verbose`: Print every scan"]);
  assert.deepEqual(says("What does the --dry-run flag do?"), ["docs/cli.md:16 Sorts without moving anything."]);
  assert.deepEqual(says("What is the default value of retryDelay?"), ["docs/cli.md:18 `retryDelay` - Milliseconds between two scans"]);
});
test("one flag with two meanings gets both", () => assert.equal(says("what does -o do?").length, 2));
test("a flag nobody defines, or a question about more than the option, is left to search", () => {
  for (const q of ["what does -x do?", "does --verbose slow down the build?", "how do I turn off --verbose in CI?", "what does it do?", "is it well-known?"]) assert.deepEqual(says(q), [], q);
});
test("asked in plain words, the whole way through", () => {
  const lib: Library = { repo: "a/tool", docs, left: 0 };
  const a = askRepo(lib, "What does the retry delay do?");
  assert.deepEqual([a.outcome, a.path, a.lines], ["found", "docs/cli.md", [18]]);
  assert.equal(askRepo(lib, "What does -x do?").outcome, "refused");
});
