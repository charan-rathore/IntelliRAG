import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

// The router's dev server writes a `Hello "/check"!` page over any route file it finds missing,
// and it did so during a branch switch. That page builds, type checks and merges like a real one.
test("no route is the router's placeholder", () => {
  const dir = new URL("../routes/", import.meta.url);
  const files = readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f));
  assert.ok(files.length > 5);
  assert.deepEqual(files.filter((f) => /<div>Hello "/.test(readFileSync(new URL(f, dir), "utf8"))), []);
});
