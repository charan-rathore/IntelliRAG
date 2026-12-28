import assert from "node:assert/strict";
import { test } from "node:test";
import { repoFrom } from "./landing-repo";

test("a repo can be typed or pasted the way people have it", () => {
  for (const t of ["vitejs/vite", "https://github.com/vitejs/vite", "github.com/vitejs/vite/issues/12", " http://www.github.com/vitejs/vite.git ", "https://github.com/vitejs/vite?tab=readme#top"]) assert.equal(repoFrom(t), "vitejs/vite", t);
});
test("anything else isn't a repo, so it can't steer the download elsewhere", () => {
  for (const t of ["", "vite", "how do I pause the queue?", "https://evil.example/a/b", "../../etc/passwd", "a/..", "and/or what"]) assert.equal(repoFrom(t), null, t);
});
test("a repo is found in what people really paste, and GitHub's own pages aren't repos", () => {
  for (const t of ["git clone https://github.com/vitejs/vite.git", "gh repo clone vitejs/vite", "<https://github.com/vitejs/vite>", "[vite](https://github.com/vitejs/vite)", "have a look at https://github.com/vitejs/vite.", "vitejs/vite,", "\u200bvitejs/vite", "https://raw.githubusercontent.com/vitejs/vite/main/README.md"]) assert.equal(repoFrom(t), "vitejs/vite", t);
  for (const t of ["https://github.com/topics/rust", "https://github.com/orgs/vitejs", "https://github.com/features/actions", "https://notgithub.com/a/b", "https://github.com.evil.example/a/b"]) assert.equal(repoFrom(t), null, t);
});
