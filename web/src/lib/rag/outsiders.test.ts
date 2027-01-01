import assert from "node:assert/strict";
import { test } from "node:test";
import { ifNobodyAnswers, outsiders, type Treats } from "./outsiders";
import { type Opened, recordOf } from "./welcome";

const DAY = 86_400_000, day = (n: number) => new Date(Date.UTC(2026, 9, 1) + n * DAY).toISOString();
/** `m` merged, `w` waiting, `c` closed, each from somebody else. */
const sent = (m: number, w: number, c: number): Opened[] => [...Array(m + w + c)].map((_, i) => ({ number: i, state: i >= m && i < m + w ? "open" : "closed", created_at: day(0), closed_at: i >= m && i < m + w ? null : day(3), merged_at: i < m ? day(3) : null, author_association: "NONE", user: { login: `p${i}` } }));
const none = { rules: [], label: null, free: false };
const treats = (m: number, w: number, c: number, more: Partial<Treats> = {}): Treats => ({ repo: "o/r", archived: false, welcome: recordOf(sent(m, w, c), new Set(), false), gate: null, claiming: none, guide: "CONTRIBUTING.md", ...more });

test("where most are left waiting, silence isn't a no, and theirs may wait too", () => {
  const said = ifNobodyAnswers(treats(41, 82, 7)); assert.match(said, /usual thing here, not a no: 82 of 130/); assert.match(said, /names it is fair/); assert.match(said, /wait too/);
});
test("where nearly everybody is answered, ask once more", () => assert.match(ifNobodyAnswers(treats(40, 2, 8)), /one more short comment/));
test("the project's own rule beats what usually happens", () => {
  const rule = ifNobodyAnswers(treats(41, 82, 7, { claiming: { ...none, rules: [{ text: "You must be assigned before you start.", path: "CONTRIBUTING.md", line: 4 }] } }));
  assert.match(rule, /Read its rule/); assert.match(rule, /must be assigned/); assert.doesNotMatch(rule, /is fair/);
  assert.match(ifNobodyAnswers(treats(1, 5, 30, { gate: { kind: "shut", text: "We do not accept pull requests.", path: "CONTRIBUTING.md", lines: [1] } })), /^Don't send one/);
});
test("no guide is said, and an archived project gets no advice to send one", () => {
  assert.match(ifNobodyAnswers(treats(20, 10, 5, { guide: null })), /no contributing guide/); assert.doesNotMatch(ifNobodyAnswers(treats(20, 10, 5, { archived: true })), /is fair/);
});

test("a few projects side by side: the kindest to newcomers first, and one that fails doesn't sink the rest", async () => {
  const real = globalThis.fetch, of: Record<string, Opened[]> = { "x/slow": sent(5, 30, 5), "x/kind": sent(30, 5, 5) };
  globalThis.fetch = (async (u: any) => {
    const url = decodeURIComponent(String(u)), repo = /x\/\w+/.exec(url)?.[0] ?? "";
    if (repo === "x/gone") return new Response("{}", { status: 404 });
    if (/raw\.githubusercontent/.test(url)) return new Response("", { status: 404 });
    if (/\/search\//.test(url)) { const half = /created:\S*\.\./.exec(url) && url.includes("page") ? of[repo]! : []; const items = half.map((p) => ({ ...p, pull_request: { merged_at: p.merged_at } })); const first = !seen.has(repo); seen.add(repo); return Response.json({ total_count: first ? items.length : 0, items: first ? items : [] }); }
    if (/assignees/.test(url)) return Response.json([]);
    return Response.json({ private: false, visibility: "public", full_name: repo });
  }) as typeof fetch;
  const seen = new Set<string>();
  try {
    const { text, data } = await outsiders(["x/slow", "https://github.com/x/kind", "x/gone", "x/slow"]) as { text: string; data: any };
    assert.deepEqual(data.projects.map((p: any) => p.repo), ["x/kind", "x/slow"]); assert.deepEqual(data.failed, ["x/gone"]);
    assert.match(text, /30 of 40/); assert.match(text, /nothing public/); assert.match(text, /means nothing/);
  } finally { globalThis.fetch = real; }
});
