import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { page, PREVIEWS, SITE, sharedAsk, sharedIssues } from "./seo";

const read = (m: ReturnType<typeof page>["meta"], key: string) => (m as unknown as Array<Record<string, string>>).find((x) => x.property === key || x.name === key)?.content;

test("a shared answer's preview says what was asked, and of which repo", () => {
  const shared = sharedAsk({ repo: "https://github.com/urwid/urwid", q: "How do I run the tests?" });
  const p = page({ path: "/ask", title: "Ask", description: "About", shared });
  assert.deepEqual(p.meta[0], { title: "How do I run the tests? (urwid/urwid)" });
  assert.equal(read(p.meta, "og:title"), "How do I run the tests? (urwid/urwid)");
  assert.equal(read(p.meta, "twitter:title"), "How do I run the tests? (urwid/urwid)");
  // Without the question in og:url, LinkedIn and Facebook show every link as the same page.
  assert.equal(read(p.meta, "og:url"), `${SITE}/ask?repo=urwid%2Furwid&q=How+do+I+run+the+tests%3F`);
  assert.equal(p.links[0]!.href, `${SITE}/ask`);
  assert.equal(read(p.meta, "description"), "About");
});

test("links that don't name a repo keep the page's own preview", () => {
  for (const search of [{}, { q: "hello" }, { repo: "not a repo", q: "hi" }, { repo: ["a/b"] }, { repo: { x: 1 } }]) assert.equal(sharedAsk(search), null);
  assert.equal(sharedIssues({ repo: "nope" }), null);
  assert.equal(read(page({ path: "/ask", title: "Ask", description: "About", shared: null }).meta, "og:title"), "Ask");
});

test("odd questions stay short and whole", () => {
  assert.equal(sharedAsk({ repo: "a/b", q: 2027 })!.title, "2027 (a/b)");
  assert.equal(sharedAsk({ repo: "a/b", q: "  \n " })!.title, "Ask a/b anything");
  const long = sharedAsk({ repo: "a/b", q: "👩‍💻".repeat(300) })!.title;
  assert.ok([...long].length < 100 && !/[\ud800-\udbff](?![\udc00-\udfff])/.test(long));
  assert.equal(sharedAsk({ repo: "a/b", q: "<script>alert(1)</script>" })!.title, "<script>alert(1)</script> (a/b)");
});

test("a shared issue search names the project", () => assert.equal(sharedIssues({ repo: "kivy/kivy" })!.title, "Issues you can fix in kivy/kivy"));

test("every page shares a picture of itself, and the picture exists", () => {
  for (const name of [...PREVIEWS, "home"]) assert.ok(existsSync(new URL(`../../public/og/${name}.jpg`, import.meta.url)), name);
  const image = (path: string) => read(page({ path, title: "t", description: "d" }).meta, "og:image");
  assert.equal(image("/practice"), `${SITE}/og/practice.jpg`); assert.equal(image("/"), `${SITE}/og/home.jpg`); assert.equal(image("/lab"), `${SITE}/og/home.jpg`);
});
