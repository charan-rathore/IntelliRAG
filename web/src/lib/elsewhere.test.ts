import assert from "node:assert/strict";
import test from "node:test";
import { asSearched, homeOf, lookElsewhere, pointsTo, sameError, stopsIn, type Stop } from "./elsewhere";

const PY = `Traceback (most recent call last):
  File "/home/me/app.py", line 3, in <module>
    requests.get(url)
  File "/venv/lib/python3.12/site-packages/requests/adapters.py", line 667, in send
    resp = conn.urlopen(
  File "/venv/lib/python3.12/site-packages/urllib3/connectionpool.py", line 791, in urlopen
    raise
  File "/usr/lib/python3.12/ssl.py", line 513, in wrap
    x
TypeError: urlopen() got an unexpected keyword argument 'key_password'
`;

test("a Python trace that ends in a package names it, and the last file of ours", () => {
  const s = stopsIn(PY, "psf/requests", ["src/requests/__init__.py", "src/requests/adapters.py"]);
  assert.deepEqual(s && { name: s.name, file: s.file, line: s.line, ours: s.ours, error: s.error }, { name: "urllib3", file: "urllib3/connectionpool.py", line: 791, ours: "requests/adapters.py", error: "TypeError: urlopen() got an unexpected keyword argument 'key_password'" });
});
test("it says nothing when the trace stops in this project, or in the person's own file", () => {
  assert.equal(stopsIn(PY, "urllib3/urllib3", []), null);
  assert.equal(stopsIn(`File "/venv/lib/python3.12/site-packages/click/core.py", line 1, in a\n  File "/home/me/app.py", line 3, in b\nValueError: no`, "pallets/click", []), null);
  assert.equal(stopsIn("It breaks when I press save.", "a/b", []), null);
  assert.equal(stopsIn(null, "a/b", []), null);
});
test("a workspace's own package isn't another project, and a bundled copy of somebody else's is", () => {
  const js = "TypeError: x is not a function\n    at go (/app/node_modules/@nuxt/kit/dist/index.mjs:3:4)\n    at run (/app/node_modules/nuxt/dist/index.mjs:9:1)";
  assert.equal(stopsIn(js, "nuxt/framework", ["packages/kit/package.json"]), null);
  const vite = "Error: boom\n    at go (/app/node_modules/.pnpm/rollup@4.1.0/node_modules/rollup/dist/x.js:3:4)\n    at run (/app/node_modules/vite/dist/index.js:9:1)";
  assert.equal(stopsIn(vite, "vitejs/vite", ["playground/rollup/package.json", "packages/vite/package.json"])?.name, "rollup");
});
test("JavaScript prints the error above its trace, and node's own files are skipped", () => {
  const s = stopsIn("Some words\nTypeError: cb.apply is not a function\n    at node:internal/fs:12:3\n    at /app/node_modules/graceful-fs/polyfills.js:287:18\n    at run (/app/node_modules/mine/a.js:1:2)", "me/mine", []);
  assert.equal(s?.name, "graceful-fs"); assert.equal(s?.error, "TypeError: cb.apply is not a function"); assert.equal(s?.ours, "mine/a.js");
});
test("a Go path is the address itself", async () => {
  const s = stopsIn("panic: assignment to entry in nil map\n\n/root/go/pkg/mod/github.com/spf13/viper@v1.18.0/viper.go:12 +0x1\n/src/cmd/root.go:40 +0x2", "me/tool", []);
  assert.equal(s?.name, "viper"); assert.equal(await homeOf(s!, async () => assert.fail("nothing to ask")), "spf13/viper");
});
test("links to other projects count, this one's and those in code or quotes don't", () => {
  assert.deepEqual(pointsTo("See https://github.com/a/b/issues/3 and c/d#4, also me/x#9.\n> e/f#5\n```\ng/h#6\n``` https://github.com/A/B/issues/3", "me/x"), [{ repo: "A/B", number: 3 }, { repo: "c/d", number: 4 }]);
});
test("what's searched has nothing of one person's machine in it", () => {
  assert.equal(asSearched("OSError: cannot open '/home/me/x.png' at 0x7f21 after 30 tries"), "OSError cannot open at after tries");
});
test("the same error is the whole sentence, not its words, and a short leftover proves nothing", () => {
  assert.ok(sameError("KeyError: 'gridRenderer'", "I get KeyError: 'gridRenderer' today"));
  assert.ok(!sameError("TypeError: Cannot read property '0' of null", "TypeError: Cannot read property 'x1' of null"));
  assert.ok(!sameError("TypeError: cb.apply is not a function", "apply the cb, it is a function"));
});
test("PyPI's address is only believed when it looks like the name", async () => {
  const stop = (name: string): Stop => ({ name, from: "pypi", file: "x", line: 1, ours: null, error: null });
  const at = (u: string) => async () => ({ info: { project_urls: { Funding: "https://github.com/sponsors/me", Source: u } } });
  assert.equal(await homeOf(stop("urllib3"), at("https://github.com/urllib3/urllib3")), "urllib3/urllib3");
  assert.equal(await homeOf(stop("utils"), at("https://github.com/someone/else")), null);
});
test("it follows a project that moved, and keeps only reports with the same error", async () => {
  const stop: Stop = { name: "whatwg-fetch", from: "npm", file: "x", line: 1, ours: null, error: "TypeError: Network request failed" }, asked: string[] = [];
  const ask = async <T,>(p: string): Promise<T> => {
    asked.push(p);
    if (p.includes("/comments")) return [{ body: "Fixed by other/lib#7" }] as T;
    if (p.endsWith("/issues/7")) return { number: 7, title: "Fix it", html_url: "u7", state: "closed", pull_request: { merged_at: "2026-01-01" } } as T;
    if (p === "/repos/github/fetch") return { full_name: "JakeChampion/fetch" } as T;
    if (decodeURIComponent(p).includes("repo:github/fetch ")) throw new Error("422");
    return { items: [{ number: 1, title: "TypeError: Network request failed", html_url: "u1", state: "open" }, { number: 2, title: "Something else", html_url: "u2", state: "open" }] } as T;
  };
  const r = await lookElsewhere("me/x", 3, stop, [], ask, async () => ({ repository: { url: "git+https://github.com/github/fetch.git" } }));
  assert.deepEqual(r.same.map((s) => s.number), [1]); assert.deepEqual(r.linked.map((l) => [l.number, l.state]), [[7, "merged"]]); assert.ok(asked.length <= 6);
});
test("a frame that runs on its own after an await is still a frame", () => {
  const s = stopsIn("TypeError: boom\n    at async /app/node_modules/dep/index.js:12:3\n    at /app/main.js:4:5", "me/mine", []);
  assert.equal(s?.name, "dep"); assert.equal(s?.line, 12);
  const two = stopsIn("TypeError: boom\n    at async /app/node_modules/dep/index.js:12:3\n    at async run (/app/node_modules/other/a.js:1:2)", "me/mine", []);
  assert.equal(two?.name, "dep");
});
test("a lookup GitHub refused is a failure, not a thread without links, and a deleted issue is not a failure", async () => {
  const links = [{ repo: "other/lib", number: 7 }], no = Object.assign(new Error("no"), { status: 403 }), gone = Object.assign(new Error("gone"), { status: 404 });
  const none = async () => assert.fail("nothing to ask");
  const answers = (issue: Error, comments?: Error) => async <T,>(p: string): Promise<T> => { if (p.includes("/comments")) { if (comments) throw comments; return [] as T; } throw issue; };
  await assert.rejects(lookElsewhere("me/x", 3, null, links, answers(no), none), no);
  await assert.rejects(lookElsewhere("me/x", 3, null, [], answers(no, no), none), no);
  assert.deepEqual((await lookElsewhere("me/x", 3, null, links, answers(gone), none)).linked, []);
  const one = async <T,>(p: string): Promise<T> => { if (p.includes("/comments")) return [{ body: "other/lib#8" }] as T; if (p.endsWith("/7")) throw no; return { number: 8, title: "t", html_url: "u8", state: "open" } as T; };
  assert.deepEqual((await lookElsewhere("me/x", 3, null, links, one, none)).linked.map((l) => l.number), [8]);
});
