import { edit, line, run, start, theyMerge, tip, type Repo } from "./git-sim";

export type Lesson = { id: string; title: string; story: string; from: () => Repo; steps: Array<{ say: string; hint: string; done: (r: Repo, was: Repo) => boolean; then?: (r: Repo) => Repo }>; learned: string };
const play = (r: Repo, ...cmds: string[]) => cmds.reduce((x, c) => { const a = run(x, c); if (a.bad) throw new Error(`${c}: ${a.out}`); return a.repo; }, r);
const own = (r: Repo, b = r.head) => line(r, r.branches[b]).filter((id) => r.commits[id]!.by === "you");
const mine = (r: Repo) => Object.keys(r.branches).find((b) => b !== "main") ?? "fix-reader";

export const LESSONS: Lesson[] = [
  { id: "first", title: "Send your first fix", story: "You found the bug. Get the fix to GitHub without touching main.", from: () => start(), learned: "A branch is yours to make a mess in. main never knew.",
    steps: [
      { say: "Make a branch for the work.", hint: "git switch -c fix-reader", done: (r) => r.head !== "main", then: (r) => edit(r, "reader.py", "test_reader.py", "notes.txt") },
      { say: "You fixed reader.py and wrote a test. notes.txt is only for you. Pick the two that belong.", hint: "git add reader.py test_reader.py", done: (r) => r.files["reader.py"] === "staged" && r.files["test_reader.py"] === "staged" && r.files["notes.txt"] !== "staged" },
      { say: "Save them as one step, with a message.", hint: 'git commit -m "Fix empty lines"', done: (r) => own(r).length > 0 },
      { say: "Send the branch to GitHub.", hint: "git push -u origin fix-reader", done: (r) => r.remote[r.head] === tip(r) && r.head !== "main" },
    ] },
  { id: "moved", title: "main moved while you worked", story: "Two other fixes were merged since you started. Your pull request says it's out of date.", learned: "Fetch only looks. Rebase replays your work on top of theirs, so the reviewer sees just your change.",
    from: () => theyMerge(theyMerge(play(edit(play(start(), "git switch -c fix-reader"), "reader.py"), "git add .", 'git commit -m "Fix empty lines"', "git push -u origin fix-reader"), "Faster start"), "Fix typo"),
    steps: [
      { say: "See what's new on GitHub.", hint: "git fetch", done: (r) => r.remote.main === r.server },
      { say: "Put your commit on top of it.", hint: "git rebase origin/main", done: (r) => line(r, tip(r)).includes(r.server) && r.head !== "main" },
      { say: "Your commit has a new id now, so the old one on GitHub has to be replaced. Try a plain push first and read what it says.", hint: "git push --force-with-lease", done: (r) => r.remote[r.head] === tip(r) },
    ] },
  { id: "wrong", title: "You committed to main by mistake", story: "It happens to everybody. The commit is fine, it's only in the wrong place.", learned: "A branch is a name pointing at a commit. You moved two names. The work never moved.",
    from: () => play(edit(start(), "reader.py"), "git add .", 'git commit -m "Fix empty lines"'),
    steps: [
      { say: "Give your commit a branch of its own. You'll stand on both for a moment.", hint: "git switch -c fix-reader", done: (r) => r.head !== "main" && own(r).length === 1 },
      { say: "Go back to main.", hint: "git switch main", done: (r) => r.head === "main" },
      { say: "Put main back where GitHub has it.", hint: "git reset --hard origin/main", done: (r) => r.branches.main === r.remote.main && own(r, mine(r)).length === 1 },
    ] },
  { id: "picked", title: "You picked the wrong file", story: "git add . took your private notes too. Nothing is committed yet.", learned: "Undoing a pick is safe. Undoing without --staged throws the words away.",
    from: () => play(edit(play(start(), "git switch -c fix-reader"), "reader.py", "notes.txt"), "git add ."),
    steps: [
      { say: "Look at what's picked.", hint: "git status", done: () => true },
      { say: "Unpick notes.txt, and keep what's in it.", hint: "git restore --staged notes.txt", done: (r) => r.files["notes.txt"] === "changed" && r.files["reader.py"] === "staged" },
      { say: "Commit the rest.", hint: 'git commit -m "Fix empty lines"', done: (r) => own(r).length === 1 && r.commits[tip(r)]!.files.join() === "reader.py" },
    ] },
  { id: "undo", title: "Undo something others already have", story: "Your merged change broke somebody's build. It's on GitHub, so it can't just vanish.", learned: "Reset rewrites the past, which is fine while it's only yours. Revert adds to it, which is fine for everybody.",
    from: () => { const r = play(edit(play(start(), "git switch -c undo-cache"), "reader.py"), "git add .", 'git commit -m "Add a cache"', "git push -u origin undo-cache"); return r; },
    steps: [
      { say: "Find the commit's id.", hint: "git log", done: () => true },
      { say: "Add a commit that does the opposite.", hint: "git revert HEAD", done: (r) => r.commits[tip(r)]!.msg.startsWith("Revert") },
      { say: "Send it.", hint: "git push", done: (r) => r.remote[r.head] === tip(r) && r.commits[tip(r)]!.msg.startsWith("Revert") },
    ] },
];
