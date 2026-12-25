import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { gzipSync } from "node:zlib";
import { handleCheckRequest, MAX_ANSWER, MAX_CLAIMS } from "./proofread.server.ts";

const entry = (path: string, text: string, type = "0") => {
  const head = Buffer.alloc(512), body = Buffer.from(text);
  head.write(path, 0); head.write(body.length.toString(8).padStart(11, "0"), 124); head.write(type, 156);
  return Buffer.concat([head, body, Buffer.alloc((512 - (body.length % 512)) % 512)]);
};
const sha = "a".repeat(40), files = [entry("pax_global_header", `52 comment=${sha}\n`, "g"), entry("r-1/", "", "5"), entry("r-1/src/a.ts", "export function readRepo() {}\n")];
const archive = Buffer.concat([...files, Buffer.alloc(1024)]), real = globalThis.fetch;
let asked: string[] = [];
const serve = (body: () => Response) => { asked = []; globalThis.fetch = (async (url: string) => { asked.push(url); return body(); }) as unknown as typeof fetch; };
const send = async (body: unknown) => { const r = await handleCheckRequest(new Request("http://x/api/check", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) })); return { status: r.status, body: (await r.json()) as Record<string, unknown> & { marks?: Array<{ verdict: string }> } }; };
afterEach(() => { globalThis.fetch = real; });

describe("POST /api/check", () => {
  it("marks an answer and says which commit it looked at", async () => {
    serve(() => new Response(new Uint8Array(gzipSync(archive))));
    const { status, body } = await send({ repo: "https://github.com/o/r/issues", answer: "`readRepo()` is in `src/a.ts`, and `readNothing()` too." });
    assert.equal(status, 200);
    assert.deepEqual([body.repo, body.commit, body.files, body.marks!.map((m) => m.verdict)], ["o/r", sha, 1, ["found", "found", "missing"]]);
    assert.deepEqual(asked, ["https://codeload.github.com/o/r/tar.gz/HEAD"]);
  });
  it("marks nothing when the archive was cut short, rather than say nowhere", async () => {
    for (const cut of [gzipSync(Buffer.concat(files)), gzipSync(archive).subarray(0, 60)]) {
      serve(() => new Response(new Uint8Array(cut)));
      const { status, body } = await send({ repo: "o/r", answer: "`readNothing()`" });
      assert.deepEqual([status, "marks" in body], [502, false]);
    }
  });
  it("fetches nothing when there's nothing to look up", async () => {
    serve(() => { throw new Error("asked"); });
    assert.deepEqual((await send({ repo: "o/r", answer: "Use good names." })).body.marks, []);
    assert.equal(asked.length, 0);
  });
  it("turns away an answer that names thousands of things, before fetching", async () => {
    serve(() => { throw new Error("asked"); });
    const many = (n: number) => Array.from({ length: n }, (_, i) => `\`a_${i.toString(36)}\``).join(" ");
    assert.equal((await send({ repo: "o/r", answer: many(MAX_CLAIMS + 1) })).status, 413);
    assert.equal(asked.length, 0);
    serve(() => new Response(new Uint8Array(gzipSync(archive))));
    assert.equal((await send({ repo: "o/r", answer: many(MAX_CLAIMS) })).status, 200);
  });
  it("only ever asks GitHub, and refuses what isn't a repo or an answer", async () => {
    serve(() => new Response("", { status: 404 }));
    for (const repo of ["http://169.254.169.254/latest", "o", "../../etc", "o/..", 7, null]) assert.equal((await send({ repo, answer: "`a_b`" })).status, 400, String(repo));
    for (const answer of ["", "  ", 5]) assert.equal((await send({ repo: "o/r", answer })).status, 400);
    assert.equal((await send("{")).status, 400);
    assert.equal((await send({ repo: "o/r", answer: "x".repeat(MAX_ANSWER + 1) })).status, 413);
    assert.equal(asked.length, 0);
    assert.equal((await send({ repo: "o/r", answer: "`a_b`" })).status, 404);
  });
});
