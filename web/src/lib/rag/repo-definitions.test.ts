import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { tarFiles } from "./repo-archive.server.ts";
import { repoDefinitions } from "./repo-definitions.server.ts";
import { leadsFromCode } from "./issue-scout.ts";

const entry = (path: string, text: string, type = "0") => {
  const head = Buffer.alloc(512), body = Buffer.from(text);
  head.write(path.slice(0, 100), 0); head.write(body.length.toString(8).padStart(11, "0"), 124); head.write(type, 156);
  return Buffer.concat([head, body, Buffer.alloc((512 - (body.length % 512)) % 512)]);
};
const long = `r-main/${"deep/".repeat(30)}client.py`;
const record = (() => { const s = ` path=${long}\n`; let n = s.length + 1; while (`${n}${s}`.length !== n) n = `${n}${s}`.length; return `${n}${s}`; })();
const archive = Buffer.concat([
  entry("r-main/", "", "5"), entry("r-main/src/headers.py", "class HeaderMap:\n    def parse_headers(self): pass\n"),
  entry("r-main/tests/test_headers.py", "class HeaderMap: pass\n"), entry("pax", record, "x"), entry("short", "class DeepClient: pass\n"), Buffer.alloc(1024),
]);
async function* pieces(b: Buffer, n: number) { for (let i = 0; i < b.length; i += n) yield b.subarray(i, i + n); }
const real = globalThis.fetch;
afterEach(() => { globalThis.fetch = real; });

describe("reading a repository's archive", () => {
  it("gives the same files however the bytes are cut, long paths included", async () => {
    for (const n of [7, 512, 100_000]) {
      const got: string[] = [];
      for await (const f of tarFiles(pieces(archive, n), (p) => p.endsWith(".py"))) got.push(f.path);
      assert.deepEqual(got, ["src/headers.py", "tests/test_headers.py", long.slice("r-main/".length)]);
    }
  });
  it("links names to the files that define them, tests left out, without sending a token", async () => {
    let asked: any;
    globalThis.fetch = (async (_: any, init: any) => { asked = init; return new Response(new Uint8Array(gzipSync(archive))); }) as typeof fetch;
    const code = await repoDefinitions("o", "one", "main");
    assert.deepEqual(code!.definedIn("HeaderMap"), ["src/headers.py"]);
    assert.equal(JSON.stringify(asked.headers).toLowerCase().includes("authorization"), false);
  });
  it("says it couldn't, instead of failing, on a missing, oversized or broken archive", async () => {
    globalThis.fetch = (async () => new Response("no", { status: 404 })) as typeof fetch;
    assert.equal(await repoDefinitions("o", "two", "main"), null);
    globalThis.fetch = (async () => new Response("x", { headers: { "content-length": "99000000" } })) as typeof fetch;
    assert.equal(await repoDefinitions("o", "three", "main"), null);
    globalThis.fetch = (async () => new Response("not a gzip file")) as typeof fetch;
    assert.equal(await repoDefinitions("o", "four", "main"), null);
  });
});

describe("leads from the code", () => {
  const code = { definedIn: (n: string) => ({ HeaderMap: ["src/map.py"], common_name: ["a", "b", "c", "d", "e", "f", "g"] })[n] ?? [] };
  it("puts the file that defines the named class above a file that only shares a word", () => {
    const leads = leadsFromCode({ title: "HeaderMap drops headers", body: "see `common_name`" }, [{ path: "src/headers.py", why: "w", strength: "lexical" }], code);
    assert.deepEqual(leads.map((l) => l.path), ["src/map.py", "src/headers.py"]);
    assert.match(leads[0]!.why, /it defines `HeaderMap`, which the issue mentions/);
  });
  it("keeps a stack trace first", () => {
    const leads = leadsFromCode({ title: "HeaderMap drops headers", body: "" }, [{ path: "src/x.py", why: "appears in the stack trace", strength: "trace" }], code);
    assert.equal(leads[0]!.path, "src/x.py");
  });
});
