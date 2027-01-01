// node --test integrations/chrome/test.mjs, from web/ so its TypeScript loader is used.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
const { here } = await import("./src/here.ts");
const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

test("the button appears on public issues, pull requests and queues, and nowhere else", () => {
  assert.deepEqual(here("/acme/api/issues/7", true, "me", "you")?.ask, { kind: "issue", repo: "acme/api", number: 7 });
  assert.deepEqual(here("/acme/api/pull/7/files", true, "me", "you")?.ask, { kind: "pull", repo: "acme/api", number: 7, mine: false });
  assert.equal(here("/acme/api/pull/7", true, "me", "me")?.ask.mine, true);
  assert.equal(here("/acme/api/pull/7", true, "", "")?.ask.mine, false);
  assert.deepEqual(here("/acme/api/pulls", true, "", "")?.ask, { kind: "queue", repo: "acme/api" });
  for (const p of ["/", "/acme/api", "/acme/api/issues", "/acme/api/pulls/me", "/settings/profile"]) assert.equal(here(p, true, "me", "me"), null, p);
});
test("a private project is left alone", () => assert.equal(here("/acme/secret/issues/7", false, "me", "me"), null));
test("it can reach three hosts and read one site, and nothing it shows is markup", () => {
  const m = JSON.parse(read("./manifest.json"));
  assert.deepEqual(m.content_scripts[0].matches, ["https://github.com/*"]);
  assert.deepEqual(m.permissions, ["storage"]);
  assert.deepEqual(m.host_permissions, ["https://api.github.com/*", "https://tryintellirag.vercel.app/*", "https://api.typesafe.ai/*"]);
  assert.doesNotMatch(read("./src/content.ts") + read("./src/options.ts"), /innerHTML|insertAdjacentHTML|document\.write/);
  assert.doesNotMatch(read("./src/content.ts"), /storage\./);
});
