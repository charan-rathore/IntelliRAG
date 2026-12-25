import { test } from "node:test";
import assert from "node:assert/strict";
import { MOST_FOLDERS, someOf, wholeTree, type Entry, type Listing } from "./repo-tree";

const file = (path: string): Entry => ({ path, type: "blob", size: 100, sha: path }), folder = (path: string): Entry => ({ path, type: "tree", sha: path });
const paths = (t: { tree: Entry[] }) => t.tree.filter((e) => e.type === "blob").map((e) => e.path).sort();

test("a complete list is used as it is, with nothing more asked for", async () => {
  const out = await wholeTree({ tree: [file("README.md")], truncated: false }, "a/small", () => assert.fail("asked again"));
  assert.deepEqual([paths(out), out.missing], [["README.md"], []]);
});

test("the folders a cut list never reached are read, and the one it stopped in again", async () => {
  // As LLVM comes back: the list ends inside libc, before llvm and its docs.
  const cut: Listing = { truncated: true, tree: [file("README.md"), folder("clang"), file("clang/README.md"), folder("libc"), file("libc/a.md")] };
  const asked: string[] = [], more: Record<string, Listing> = {
    HEAD: { tree: [file("README.md"), folder("clang"), folder("libc"), folder("llvm"), file("pyproject.toml")] },
    libc: { tree: [file("a.md"), file("b.md")] }, llvm: { tree: [file("docs/GettingStarted.md")] },
  };
  const out = await wholeTree(cut, "llvm/llvm-project", async (ref) => { asked.push(ref); return more[ref]!; });
  assert.deepEqual(paths(out), ["README.md", "clang/README.md", "libc/a.md", "libc/b.md", "llvm/docs/GettingStarted.md", "pyproject.toml"]);
  assert.deepEqual(asked, ["HEAD", "llvm", "libc"]);
  assert.deepEqual(out.missing, []);
});

test("what still isn't complete is named", async () => {
  const cut: Listing = { truncated: true, tree: [file("a/x.md")] };
  const root = { tree: [folder("a"), folder("b"), folder("c")] };
  const out = await wholeTree(cut, "o/r", async (ref) => ref === "HEAD" ? root : ref === "a" ? { tree: [file("x.md")] } : ref === "b" ? { tree: [file("y.md")], truncated: true } : null);
  assert.deepEqual([paths(out), out.missing], [["a/x.md", "b/y.md"], ["b", "c"]]);
  assert.deepEqual((await wholeTree(cut, "o/r", async () => null)).missing, ["part of it"]);
});

test("a visitor's hourly requests aren't spent on one repo", async () => {
  const root = { tree: [...Array.from({ length: 40 }, (_, i) => folder(`m${String(i).padStart(2, "0")}`)), folder("website")] };
  let n = 0;
  const out = await wholeTree({ truncated: true, tree: [file("a.md")] }, "o/r", async (ref) => { n += 1; return ref === "HEAD" ? root : { tree: [file("i.md")] }; });
  assert.equal(n, MOST_FOLDERS + 1);
  assert.equal(out.missing.length, 41 - MOST_FOLDERS);
  assert.ok(paths(out).includes("website/i.md"), "docs come before the rest");
});

test("a long list of folders is said briefly", () => {
  assert.deepEqual([someOf(["a"]), someOf(["a", "b"]), someOf(["a", "b", "c"]), someOf(["a", "b", "c", "d", "e"])], ["a", "a and b", "a, b and c", "a, b and 3 more"]);
});
