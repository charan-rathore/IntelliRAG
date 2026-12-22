import assert from "node:assert/strict";
import { test } from "node:test";
import { repoFrom } from "./landing-repo";

test("a repo can be typed or pasted the way people have it", () => {
  for (const t of ["vitejs/vite", "https://github.com/vitejs/vite", "github.com/vitejs/vite/issues/12", " http://www.github.com/vitejs/vite.git ", "https://github.com/vitejs/vite?tab=readme#top"]) assert.equal(repoFrom(t), "vitejs/vite", t);
});
test("anything else isn't a repo, so it can't steer the download elsewhere", () => {
  for (const t of ["", "vite", "how do I pause the queue?", "https://evil.example/a/b", "../../etc/passwd", "a/..", "and/or what"]) assert.equal(repoFrom(t), null, t);
});
