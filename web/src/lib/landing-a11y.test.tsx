import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { Landing } from "../components/landing/landing";

// Each landing section names itself with aria-labelledby, so a screen reader
// can list them ("How it works", "Benchmarks"…). Most pointed at ids that
// didn't exist, which leaves the regions unnamed.
test("every aria-labelledby on the landing page points at an element that exists", () => {
  const html = renderToStaticMarkup(<Landing />);
  const refs = [...html.matchAll(/aria-labelledby="([^"]+)"/g)].flatMap((m) => m[1]!.split(/\s+/));
  assert.ok(refs.length >= 5);
  const missing = refs.filter((id) => !html.includes(`id="${id}"`));
  assert.deepEqual(missing, []);
});
