import { test } from "node:test";
import assert from "node:assert/strict";
import { askRepo, docsWorthReading, type Library } from "./ask-repo";
import { currentDocs, olderAsked } from "./doc-versions";

const pages = (folder: string, names = ["install", "sessions", "queues", "scaling"]) => names.map((n) => `${folder}/${n}.md`);
const kept = (...paths: string[]) => currentDocs(paths).now;

test("only the newest copy of the docs is read", () => {
  // As KEDA keeps them. 2.9 is older than 2.19, whatever the alphabet says.
  const all = ["1.4", "2.9", "2.18", "2.19"].flatMap((v) => pages(`content/docs/${v}`));
  assert.deepEqual(kept("README.md", ...all), ["README.md", ...pages("content/docs/2.19")]);
  assert.deepEqual(currentDocs(all).older.map((o) => o.version), ["2.18", "2.9", "1.4"]);
  assert.deepEqual(kept(...pages("docs/v9"), ...pages("docs/v10")), pages("docs/v10"));
  assert.deepEqual(kept(...pages("spec/2024-11-05"), ...pages("spec/2026-07-28"), ...pages("spec/draft")), pages("spec/2026-07-28"));
});
test("docs beside a folder of versions are the current ones", () => {
  assert.deepEqual(kept(...pages("website/docs"), ...pages("website/versioned_docs/version-29.7")), pages("website/docs"));
  const jest = [...pages("docs"), ...pages("website/versioned_docs/version-29.7"), ...pages("website/versioned_docs/version-30.5")];
  assert.deepEqual(kept(...jest), pages("docs"));
  assert.deepEqual(currentDocs(jest).older.map((o) => o.folder), ["website/versioned_docs/version-30.5", "website/versioned_docs/version-29.7"]);
  assert.deepEqual(kept(...pages("docs"), ...pages("versioned_docs/version-v8"), ...pages("versioned_docs/version-2.0-2.4")), pages("docs"));
  assert.deepEqual(kept(...pages("docs"), ...pages("docs/legacy")), pages("docs"));
  assert.deepEqual(kept(...pages("docs/1.x"), ...pages("docs/latest")), pages("docs/latest"));
});
test("a page dropped from the current docs isn't read from the old ones", () => {
  assert.deepEqual(kept(...pages("docs/v2"), ...pages("docs/v1"), "docs/v1/removed.md"), pages("docs/v2"));
});
test("two versions of an API that are both in use are both read, newest first", () => {
  const both = ["docs/api/v1/README.md", "docs/api/v2/README.md", "docs/api/v2/errors.md"];
  assert.deepEqual(docsWorthReading(both.map((path) => ({ path }))), ["docs/api/v2/errors.md", "docs/api/v2/README.md", "docs/api/v1/README.md"]);
  assert.deepEqual(kept("docs/v1/a.md", "docs/v1/b.md", "docs/v1/c.md", "docs/v2/x.md"), ["docs/v1/a.md", "docs/v1/b.md", "docs/v1/c.md", "docs/v2/x.md"]);
});
test("numbered chapters aren't versions", () => {
  const course = ["tutorial/01/intro.md", "tutorial/02/intro.md", "tutorial/03/intro.md", "chapter-1/a.md", "chapter-2/a.md"];
  assert.deepEqual(kept(...course), course);
});
test("a question about an older version is sent to that version's docs", () => {
  const older = [{ version: "2.9", folder: "docs/2.9", pages: 9 }, { version: "1", folder: "docs/v1", pages: 9 }];
  assert.deepEqual(["does 2.9 scale to zero?", "how do I install v1?", "v1.4 sessions?", "does 2.19 scale?", "how long is 1 session?", "is it faster than 10 workers?"].map((q) => olderAsked(older, q)?.version), ["2.9", "1", "1", undefined, undefined, undefined]);
  const l = { repo: "a/tool", left: 0, older, docs: [{ path: "README.md", text: "# Tool\n\nSessions expire after 12 hours.\n" }] } as Library;
  const a = askRepo(l, "How long until sessions expire in 2.9?");
  assert.deepEqual([a.outcome, a.link!.url], ["refused", "https://github.com/a/tool/tree/HEAD/docs/2.9"]);
});
test("another tool's version isn't a version of these docs", () => {
  const older = ["3.10", "1.5", "2"].map((version) => ({ version, folder: version, pages: 9 })), asked = (q: string) => olderAsked(older, q, "acme/queue")?.version;
  for (const q of ["Does it work with Python 3.10?", "Can it run on 1.5 GB of memory?", "Does it support TLS 1.5?", "Is HTTP version 2 supported?"]) assert.equal(asked(q), undefined, q);
  for (const [q, v] of [["How do I install 3.10?", "3.10"], ["queue 1.5 retries", "1.5"], ["in v2 how do I log in?", "2"], ["How do I upgrade from version 1.5?", "1.5"], ["3.10 changes", "3.10"]] as const) assert.equal(asked(q), v, q);
});
