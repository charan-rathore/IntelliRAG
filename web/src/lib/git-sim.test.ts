import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LESSONS } from "./git-lessons";
import { edit, line, means, parts, run, start, theyMerge, tip, type Repo } from "./git-sim";

const all = (r: Repo, ...c: string[]) => c.reduce((x, y) => { const a = run(x, y); assert.ok(!a.bad, `${y}: ${a.out}`); return a.repo; }, r);
test("every lesson can be finished with its own hints, and no step is done before it's asked", () => {
  for (const l of LESSONS) {
    let r = l.from();
    for (const [i, s] of l.steps.entries()) {
      const looks = /^git (?:status|log)$/.test(s.hint); if (!looks) assert.ok(!s.done(r, r), `${l.id} ${i} is already done`);
      const a = run(r, s.hint); assert.ok(!a.bad, `${s.hint}: ${a.out}`); assert.ok(s.done(a.repo, r), `${l.id} ${i}`); r = s.then ? s.then(a.repo) : a.repo;
      for (const p of parts(s.hint)) assert.ok(means(p, a.repo).length > 3);
    }
  }
});
test("a refused command changes nothing", () => {
  const r = edit(start(), "reader.py");
  for (const c of ["git push", "git commit -m x", "git switch nowhere", "git add missing.py", "git push -u origin main", "rm -rf /", "git", "git frobnicate", "git reset --hard nope"]) { const a = run(r, c); assert.equal(a.bad, true, c); assert.equal(a.repo, r, c); }
});
test("fetch looks, pull moves, and a rewritten branch isn't pushed by accident", () => {
  let r = theyMerge(start(), "New"); const was = r.branches.main;
  r = all(r, "git fetch"); assert.equal(r.branches.main, was); assert.equal(r.remote.main, r.server);
  r = all(r, "git pull"); assert.equal(r.branches.main, r.server);
  r = all(edit(all(r, "git switch -c f"), "reader.py"), "git commit -am one", "git push -u origin f", "git commit --amend -m two");
  assert.equal(run(r, "git push").bad, true); assert.equal(all(r, "git push --force-with-lease").remote.f, tip(r));
});

/** The same commands in the real git: same shape of history, same files picked. */
test("it does what git does", () => {
  const dir = mkdtempSync(join(tmpdir(), "sim-")), env = { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t", GIT_CONFIG_GLOBAL: "/dev/null", GIT_EDITOR: "true" };
  const real = (...a: string[]) => execFileSync("git", a, { cwd: dir, env, encoding: "utf8", stdio: "pipe" }).trimEnd(), put = (f: string, t: string) => writeFileSync(join(dir, f), t);
  try {
    real("init", "-q", "-b", "main"); for (const f of ["reader.py", "test_reader.py", "notes.txt"]) put(f, "one\n"); real("add", "."); real("commit", "-qm", "First commit"); real("commit", "-q", "--allow-empty", "-m", "Add the reader"); real("commit", "-q", "--allow-empty", "-m", "Release 1.0");
    let sim = start(), n = 0;
    const same = (why: string) => {
      assert.deepEqual(line(sim, tip(sim)).map((id) => sim.commits[id]!.msg), real("log", "--format=%s", "--topo-order").split("\n"), why);
      const state = Object.fromEntries(real("status", "--porcelain").split("\n").filter(Boolean).map((l) => [l.slice(3), l[0] === "M" ? "staged" : "changed"]));
      assert.deepEqual(Object.fromEntries(Object.entries(sim.files).filter(([, v]) => v !== "same")), state, why);
      assert.equal(sim.head, real("branch", "--show-current"), why);
    };
    const both = (...cmds: Array<string | string[]>) => { for (const c of cmds) { if (Array.isArray(c)) { n++; for (const f of c) put(f, `${f} ${n}\n`); sim = edit(sim, ...c); } else { sim = all(sim, c); real(...parts(c).slice(1).map((p) => p.replace(/^"|"$/g, ""))); } same(String(c)); } };
    both("git switch -c fix", ["reader.py", "notes.txt"], "git add .", "git restore --staged notes.txt", 'git commit -m "Fix it"', "git stash", "git switch main", "git switch -c other", ["test_reader.py"], 'git commit -am "Test it"', "git rebase fix", "git reset --soft HEAD~1", 'git commit -m "Test again"', "git reset HEAD~1", "git add test_reader.py", 'git commit -m "Third time"', 'git commit --amend -m "Fourth"', "git revert --no-edit HEAD".replace(" --no-edit", ""), "git switch fix", "git stash pop", "git restore notes.txt", "git cherry-pick other~1", "git switch main", "git merge fix", "git branch -d fix", "git reset --hard HEAD~1");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
