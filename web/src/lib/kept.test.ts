import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { listOf, matches, textOf } from "./kept";

const bytes = (t: string) => new TextEncoder().encode(t).buffer as ArrayBuffer, HELLO = "git:ce013625030ba8dba906f756967f9e9ca394464a", real = globalThis.fetch;
function browser() {
  const shelves = new Map<string, Map<string, Response>>();
  Object.assign(globalThis, { caches: { open: async (n: string) => { const s = shelves.get(n) ?? new Map<string, Response>(); shelves.set(n, s); return { match: async (k: string) => s.get(k)?.clone(), put: async (k: string, r: Response) => void s.set(k, r), keys: async () => [...s.keys()], delete: async (k: string) => s.delete(k) }; } } });
}
afterEach(() => { globalThis.fetch = real; Reflect.deleteProperty(globalThis, "caches"); });
const serve = (text: string) => { let n = 0; globalThis.fetch = (async () => { n++; return new Response(text); }) as typeof fetch; return () => n; };

test("knows a file by the same fingerprint git and jsDelivr give it", async () => {
  assert.ok(await matches(HELLO, bytes("hello\n")));
  assert.ok(await matches(`sha256:${Buffer.from("5891b5b522d5df086d0ff0b110fbd9d21bb4fc7163af34d08286a2e846f6be03", "hex").toString("base64")}`, bytes("hello\n")));
  assert.ok(!(await matches(HELLO, bytes("hello"))));
});
test("an unchanged file is fetched once", async () => {
  browser(); const asked = serve("hello\n");
  assert.equal(await textOf("https://x/a", HELLO), "hello\n"); assert.equal(await textOf("https://x/a", HELLO), "hello\n"); assert.equal(asked(), 1);
});
test("a file that changed on the way is shown but never kept under the old fingerprint", async () => {
  browser(); const asked = serve("newer\n");
  assert.equal(await textOf("https://x/a", HELLO), "newer\n"); await textOf("https://x/a", HELLO); assert.equal(asked(), 2);
});
test("works with no cache at all", async () => { const asked = serve("hello\n"); await textOf("https://x/a", HELLO); await textOf("https://x/a", HELLO); assert.equal(asked(), 2); });
test("a list is reused for ten minutes, and a failed one never is", async () => {
  browser(); let n = 0; const get = async () => (++n === 1 ? null : { n });
  assert.equal(await listOf("https://l", get, 0), null); assert.deepEqual(await listOf("https://l", get, 1), { n: 2 }); assert.deepEqual(await listOf("https://l", get, 60_000), { n: 2 }); assert.deepEqual(await listOf("https://l", get, 11 * 60_000), { n: 3 });
});
