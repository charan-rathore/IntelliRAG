import assert from "node:assert/strict";
import test from "node:test";
import { fixedFiles, likeThis, soundsLike, withLeads, withPast, PAGES, READS } from "./like-this";
import type { FileLead } from "./rag/issue-scout";

const said = (message: string, sha = message) => ({ sha, url: `u/${sha}`, message });
const weak: FileLead = { path: ".devcontainer/on-create-command.sh", why: "its file name shares a word", strength: "lexical" }, sure: FileLead = { path: "src/click/core.py", why: "the issue names it", strength: "named" };

test("the change that shares the rare words comes first, and bots and merges never do", () => {
  const list = [said("Improve the docs for groups"), said("Hide the prompt default for hidden options"), said("Bump prompt-toolkit default from 1 to 2"), said("Merge pull request #1 from x/prompt-default"), said("Speed up the parser")];
  assert.deepEqual(soundsLike({ title: "Prompt shows the default of a hidden option", body: "" }, list).map((x) => x.said.message), ["Hide the prompt default for hidden options"]);
  assert.deepEqual(soundsLike({ title: "Zebra", body: null }, list), []); assert.deepEqual(soundsLike({ title: "Zebra" }, []), []);
});

test("only the weak leads give way to what past fixes touched", () => {
  const fix = (files: string[], title = "t") => ({ sha: title, title, url: "", files }), past = [{ score: 9, fix: fix(["src/click/termui.py", "src/click/gone.py"]) }, { score: 5, fix: fix(["src/click/termui.py", "src/click/core.py"], "b") }];
  const leads = withPast([sure, weak], past, (p) => !p.includes("gone"));
  assert.deepEqual(leads.map((l) => [l.path, l.strength]), [["src/click/core.py", "named"], ["src/click/termui.py", "past"], [weak.path, "lexical"]]); assert.match(leads[1]!.why, /^2 past changes/);
  assert.deepEqual(withPast([sure, weak], []), [sure, weak]); assert.equal(withPast([sure, weak], past, () => true, 2).length, 2);
});

test("tests, docs, deleted files and sweeping changes say nothing about where a fix goes", () => {
  assert.deepEqual(fixedFiles([{ filename: "src/a.py" }, { filename: "tests/test_a.py" }, { filename: "CHANGES.rst" }, { filename: "src/b.py", status: "removed" }]), ["src/a.py"]);
  assert.deepEqual(fixedFiles(Array.from({ length: 11 }, (_, i) => ({ filename: `src/f${i}.py` }))), []);
});

test("it reads the messages once, then only the closest changes", async () => {
  const asked: string[] = [], row = (i: number) => ({ sha: `s${i}`, html_url: `u/${i}`, parents: i === 3 ? [1, 2] : [1], commit: { message: i % 7 ? `Change ${i} to the parser` : `Prompt hidden default ${i}\n\nmore` } });
  const ask = async <T,>(p: string) => { asked.push(p); return (p.includes("/issues/") ? { title: "Prompt shows a hidden default", body: "" } : p.includes("?per_page") ? Array.from({ length: 100 }, (_, i) => row(i)) : { files: [{ filename: "src/click/termui.py", status: "modified" }] }) as T; };
  const r = await likeThis("pallets/click", 5, [weak], ask, { there: async (p) => p.endsWith("termui.py") });
  assert.equal(asked.length, 1 + PAGES + READS); assert.equal(r.read, 99 * PAGES); assert.equal(r.fixes.length, 3); assert.equal(r.leads[0]!.path, "src/click/termui.py");
  const few: string[] = []; await likeThis("a/b", 5, [weak], async <T,>(p: string) => { few.push(p); return (p.includes("/issues/") ? { title: "x" } : []) as T; }); assert.equal(few.length, 2, "a young project isn't asked for pages it doesn't have");
});

test("the plan stops naming a test for a file that is no longer first", () => {
  const pick = { leads: [weak], namedTest: "tests/test_command.py", guide: [{ title: "Where to look", detail: "old" }, { title: "Turn it into a failing test", detail: "Add a test to `tests/test_command.py` that fails." }] }, now = withLeads(pick, [sure, weak]);
  assert.equal(now.namedTest, null); assert.match(now.guide[0]!.detail, /core\.py/); assert.equal(now.guide[1]!.detail, "Add a test next to the tests for `src/click/core.py` that fails.");
  assert.equal(withLeads(pick, [weak, sure]).namedTest, "tests/test_command.py");
});
