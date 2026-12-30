import assert from "node:assert/strict";
import test from "node:test";
import { askAside, forget } from "./ask-aside";
import { askRepo, type Library } from "./ask-repo";

const lib: Library = { repo: "a/kit", left: 0, docs: [{ path: "README.md", text: "# Kit\n\nKit draws charts.\n\n## Colours\n\nSet `palette` to change the colours of a chart.\n" }] };
const fake = (sent: any[], reply: (d: any, back: (r: unknown) => void) => void) => () => {
  const w: any = { onmessage: null, onerror: null, terminate() {}, postMessage(d: any) { sent.push(d); queueMicrotask(() => reply(d, (data) => w.onmessage({ data }))); } };
  return w;
};

test("the docs are sent once, and each answer goes to the question it belongs to", async () => {
  forget(); const sent: any[] = [], held: Array<() => void> = [];
  const make = fake(sent, (d, back) => { held.push(() => back({ n: d.n, answer: { question: d.question } })); if (held.length === 2) held.reverse().forEach((f) => f()); });
  const [one, two] = await Promise.all([askAside(lib, "one", make), askAside(lib, "two", make)]);
  assert.equal(one.question, "one"); assert.equal(two.question, "two");
  assert.deepEqual(sent.map((d) => !!d.lib), [true, false]);
});
test("with no worker, or one that breaks, the page answers itself", async () => {
  const q = "how do I change the colours?", mine = askRepo(lib, q).quotes;
  forget(); assert.deepEqual((await askAside(lib, q, () => { throw new Error("no workers here"); })).quotes, mine);
  forget(); assert.deepEqual((await askAside(lib, q, fake([], (d, back) => back({ n: d.n, failed: "out of memory" })))).quotes, mine);
  forget(); const make = () => { const w: any = { onmessage: null, onerror: null, terminate() {}, postMessage() { queueMicrotask(() => w.onerror()); } }; return w; };
  assert.deepEqual((await askAside(lib, q, make)).quotes, mine); assert.deepEqual((await askAside(lib, q, make)).quotes, mine);
});
