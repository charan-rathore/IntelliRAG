import assert from "node:assert/strict";
import { test } from "node:test";
import { asks, understood } from "./explain";
import { decide, jevFrom, redact } from "./jev";
import type { PullFile } from "./pr-review";
import { addedIn, certain, codeRules, secondLook, toAsk } from "./second-look";

const file = (filename: string, patch: string): PullFile => ({ filename, status: "modified", patch, additions: 0, deletions: 0 });
const KEY = `ghp_${"a1B2".repeat(9)}`;
const answers = (p: number, seen: unknown[] = []): typeof fetch => (async (_url: string, init: RequestInit) => { const b = JSON.parse(String(init.body)); seen.push({ ...b, headers: init.headers }); return Response.json({ answers: Object.fromEntries(Object.keys(b.questions).map((k) => [k, { type: "noul", noul: p }])) }); }) as never;

test("line numbers are the new file's", () => {
  assert.deepEqual(addedIn([file("a.py", "@@ -3,3 +10,4 @@ def f():\n a\n-b\n+c\n+d\n e")]).lines.map((l) => [l.line, l.text]), [[11, "c"], [12, "d"]]);
});

test("finds what an assistant left behind, and not the words in ordinary code", () => {
  const found = certain([file("a.py", "@@ -1 +1,9 @@\n+# ... rest of the code remains unchanged\n+# ... existing code ...\n+x = 1  # the rest of the list\n+# Here's the updated code\n+args = (1, ...)\n+# See the rest of the file for how this is used")]);
  assert.deepEqual(found.map((r) => r.line), [1, 2, 4]);
  assert.equal(certain([file("notes.md", "@@ -1 +1 @@\n+... rest of the code")]).length, 0, "a page can talk about it");
});

test("a conflict needs its markers, not only a heading's underline", () => {
  assert.equal(certain([file("a.rst", "@@ -1 +1,2 @@\n+Install\n+=======")]).length, 0);
  assert.deepEqual(certain([file("a.py", "@@ -1 +1,5 @@\n+<<<<<<< HEAD\n+a\n+=======\n+b\n+>>>>>>> main")]).map((r) => r.line), [1, 3, 5]);
});

test("a key is pointed at and never repeated", () => {
  const [r] = certain([file("a.py", `@@ -1 +1 @@\n+TOKEN = "${KEY}"`)]);
  assert.equal(r!.kind, "secret");
  assert.ok(!JSON.stringify(r).includes(KEY));
});

test("asks about a comment that sits alone above code, not about one that belongs to a block or a tool", () => {
  const ask = toAsk([file("a.py", "@@ -1 +1,8 @@\n+# increment the counter\n+count += 1\n+# noqa: E501\n+y = 1\n+# Two lines\n+# explaining something\n+z = 2")], "");
  assert.deepEqual(ask.filter((a) => a.kind === "comment").map((a) => a.line), [1]);
});

test("a remark needs a likely yes, and keeps its place", async () => {
  const f = [file("a.py", "@@ -1 +7,4 @@\n+try:\n+    run()\n+except Exception:\n+    pass")];
  const yes = await secondLook({ key: "k", fetch: answers(0.91) }, f, "");
  assert.deepEqual(yes.remarks.map((r) => [r.kind, r.path, r.line, r.likely]), [["hides", "a.py", 9, 0.91]]);
  assert.equal((await secondLook({ key: "k", fetch: answers(0.6) }, f, "")).remarks.length, 0);
});

test("nobody's key goes out with a question", async () => {
  const seen: unknown[] = [];
  await secondLook({ key: "mine", fetch: answers(0, seen) }, [file("a.py", `@@ -1 +1,3 @@\n+# set the token\n+t = "${KEY}"\n+u = 1`)], "");
  assert.equal(seen.length, 1);
  assert.ok(!JSON.stringify(seen).includes(KEY));
  assert.equal(redact(["sk", "ant", "x".repeat(24)].join("-")), "[removed: looks like a key]");
});

test("the key only goes over https, or to this machine, and never into an error", async () => {
  const q = { a: { type: "noul" as const, instructions: "?" } };
  await assert.rejects(decide({ key: "k", url: "http://example.com/v1" }, "", q), /https/);
  await decide({ url: "http://localhost:8000/v1/systemone", fetch: answers(1) }, "", q);
  await assert.rejects(decide({ key: "my-key", fetch: (async () => new Response("bad key my-key", { status: 401 })) as never }, "", q), (e: Error) => /refused/.test(e.message) && !/my-key/.test(e.message));
});

test("an answer that doesn't fit its question is left out", async () => {
  const back = (answer: unknown): typeof fetch => (async () => Response.json({ answers: { a: answer } })) as never;
  for (const bad of [{ noul: 7 }, { choice: "yes" }, null, "yes"]) assert.deepEqual(await decide({ key: "k", fetch: back(bad) }, "", { a: { type: "noul", instructions: "?" } }), {});
  assert.deepEqual(await decide({ key: "k", fetch: back({ choice: "none", probabilities: { none: 1 } }) }, "", { a: { type: "choice", instructions: "?", criteria: { x: "x" } } }), {});
});

test("off unless somebody set it up", () => {
  assert.equal(jevFrom({}), null);
  assert.equal(jevFrom({ JEV_API_KEY: " k " })!.key, "k");
  assert.equal(jevFrom({ JEV_URL: "http://localhost:1" })!.key, undefined);
});

test("reads a project's rules about code, with their line", () => {
  assert.deepEqual(codeRules([{ path: "CONTRIBUTING.md", text: "# Style\n\n- Comments **must** explain why, not what.\n- Be kind to each other always.\n```\nmust not import types here ever\n```" }]), [{ text: "Comments must explain why, not what.", path: "CONTRIBUTING.md", line: 3 }]);
});

test("an answer that only says what changed is asked again, when the model is sure", async () => {
  const r = { asked: [{ name: "read_config", family: "py" as const, how: "changed" as const, path: "io.py" }], touched: ["io.py"], lines: { code: 3, tests: 0, docs: 0, made: 0 }, earlier: null }, said = { why: "I changed read_config so that it now returns an empty dict" };
  const back = (choice: string, p: number): typeof fetch => (async () => Response.json({ answers: { why: { choice, probabilities: { [choice]: p } } } })) as never;
  const still = async (f: typeof fetch) => (await understood(asks(r), said, r, [], { key: "k", fetch: f })).find((q) => q.id === "why")!.still;
  assert.match((await still(back("hollow", 0.9)))!, /What did the old code do/);
  assert.equal(await still(back("hollow", 0.6)), null, "not sure enough to send a learner back");
  assert.equal(await still(back("fits", 0.9)), null);
  assert.equal(await still((async () => { throw new Error("offline"); }) as never), null, "works without it");
});
