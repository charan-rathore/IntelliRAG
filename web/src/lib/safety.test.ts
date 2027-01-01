import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { keepsWhatVisitorsType } from "./rag/deployment-posture.server";
import { isOperator } from "./rag/operator.server";
import { ASKED, headersFor, movedTo, newNonce, plainAddress } from "./security-headers";

const csp = (o: Partial<Parameters<typeof headersFor>[0]> = {}) => headersFor({ page: true, nonce: "abc", https: true, ...o })["Content-Security-Policy"]!;

test("a script runs only with this visit's number, never because it's inline", () => {
  const scripts = /script-src ([^;]+)/.exec(csp())![1]!;
  assert.equal(scripts, "'self' 'nonce-abc'");
  assert.notEqual(newNonce(), newNonce());
  assert.ok(newNonce().length >= 22);
  assert.match(csp(), /frame-ancestors 'none'.*object-src 'none'.*base-uri 'none'/);
});

test("an API answer can't be opened as a page that does anything", () => {
  assert.equal(csp({ page: false }), "default-src 'none'; frame-ancestors 'none'");
});

test("the browser code asks nobody who isn't on the list", () => {
  const dir = new URL("../", import.meta.url), files = readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f) && !/\.test\.|\.server\.|routes\/api|practice\//.test(f));
  const asked = new Set<string>();
  for (const f of files) for (const m of readFileSync(new URL(f, dir), "utf8").matchAll(/\bfetch\([^)\n]*?["'`](https:\/\/[\w.-]+)/g)) asked.add(m[1]!);
  assert.ok(asked.size > 1, "it found the calls");
  assert.deepEqual([...asked].filter((a) => !ASKED.includes(a)), []);
});

test("spending the owner's money takes the owner's token, on a public server", () => {
  const ask = (h?: string) => new Request("https://x.dev/api/eval", h ? { headers: { authorization: h } } : {}), token = "t".repeat(32), env = { VERCEL: "1", INTELLIRAG_OPERATOR_TOKEN: token };
  assert.equal(isOperator(ask(), {}), true, "your own machine");
  assert.equal(isOperator(ask(), env), false);
  assert.equal(isOperator(ask("Bearer wrong"), env), false);
  assert.equal(isOperator(ask(`Bearer ${token}`), env), true);
  assert.equal(isOperator(ask("Bearer "), { VERCEL: "1" }), false, "no token set means nobody");
  assert.equal(isOperator(ask("Bearer short"), { VERCEL: "1", INTELLIRAG_OPERATOR_TOKEN: "short" }), false);
});

test("the visit counter learns the page and nothing about the person", () => {
  assert.equal(plainAddress("https://a.dev/issues?repo=acme/secret-plan&user=ana"), "https://a.dev/issues");
  assert.equal(plainAddress("https://a.dev/acme/secret-plan/issues/4"), "https://a.dev/a-project");
  assert.equal(plainAddress("https://a.dev/"), "https://a.dev/");
});

test("a link to an old address goes to the new one, and nothing else moves", () => {
  const to = (u: string, method = "GET") => movedTo(new Request(u, { method }));
  assert.equal(to("https://intellirag-live-own-track.vercel.app/issues?repo=a/b"), "https://tryintellirag.vercel.app/issues?repo=a/b");
  assert.equal(to("https://intellirag-live-own-track.vercel.app/api/issues?repo=a/b"), null);
  assert.equal(to("https://tryintellirag.vercel.app/issues"), null);
  assert.equal(to("https://intellirag-live-own-track-abc.vercel.app/"), null, "previews stay themselves");
  assert.equal(to("https://evil.example//x"), null);
});

test("the public demo keeps nothing a visitor types", () => {
  const was = process.env;
  try {
    process.env = { VERCEL: "1" }; assert.equal(keepsWhatVisitorsType(), false);
    process.env = { VERCEL: "1", INTELLIRAG_KEEP: "1" }; assert.equal(keepsWhatVisitorsType(), true);
  } finally { process.env = was; }
});
