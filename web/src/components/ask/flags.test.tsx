import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { Flags } from "./flags";

const shown = (text: string) => renderToStaticMarkup(<Flags text={text} />), whole = (html: string) => [...html.matchAll(/<span[^>]*nowrap[^>]*>([^<]*)<\/span>/g)].map((m) => m[1]);
test("a flag's name never breaks across two lines", () => {
  assert.deepEqual(whole(shown("Use --watch-exclude=a,b or -S for auto-imports.")), ["--watch-exclude", "-S"]);
});
test("the words stay as they were", () => {
  for (const t of ["Use --watch-exclude=a,b. Then -v", "a well-known step - and more", "--"]) assert.equal(shown(t).replace(/<[^>]+>/g, ""), t);
});
