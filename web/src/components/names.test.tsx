import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { Names } from "./names";

test("a plain name offers the projects it could be, each with its owner", () => {
  const html = renderToStaticMarkup(<Names asked="requests" found={[{ repo: "psf/requests", about: "HTTP for humans", stars: 53000 }]} go={() => {}} />);
  assert.match(html, /Which requests\?/);
  assert.match(html, /psf\/requests/);
  assert.match(html, /53,000 stars/);
});
