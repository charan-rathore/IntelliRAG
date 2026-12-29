/** A real bug of ours, worked through again with git trail on. The output is what the tool printed, with long lines cut at the dots. */
export type TrailStep = { n: number; kind: "start" | "fail" | "undo" | "think" | "pass" | "small"; title: string; typed: string; out: string; file?: string; gone?: string[]; came?: string[]; learn: string };
const RUN = "git trail run npx tsx --test src/lib/rag/issue-real-run.test.ts", FILE = "web/src/lib/contributing-facts.ts";
export const TRAIL: TrailStep[] = [
  { n: 1, kind: "start", title: "A guess", typed: 'git trail start "It suggests the docs command, because that one comes first in the guide."', out: "Trail started on tox-command.\nNext, make it happen: git trail run <your test command>", learn: "Write down what you think is wrong before you touch anything. This one turned out to be wrong, which is the point of writing it down." },
  { n: 2, kind: "fail", title: "Seen it fail", typed: RUN, out: "[trail] Failed, and kept as step 2.", file: "web/src/lib/rag/issue-real-run.test.ts", came: ['assert.equal(testCommandIn([rst], "pytest"), "tox");'], learn: "The new test wanted 'tox' and got 'tox <https://tox.readthedocs.io>'. The answer was already in that line, and we didn't read it closely." },
  { n: 3, kind: "fail", title: "First fix, same failure", typed: RUN, out: "[trail] It fails in the same way as at step 2, so what you changed since then didn't reach the cause. To take it out: git trail undo 2", file: FILE, came: ["const ONLY_DOCS = /\\b(?:tox|nox)\\b.*\\s-[es]\\s*(?:docs?|lint…"], learn: "Without this message you'd build a second fix on top of the first one. That's how a pull request ends up with code nobody can explain." },
  { n: 4, kind: "undo", title: "Back to step 2", typed: "git trail undo 2", out: "Your files are as they were at step 2 (1 file changed back). Changed your mind? git trail undo 3", file: FILE, gone: ["const ONLY_DOCS = /\\b(?:tox|nox)\\b.*\\s-[es]\\s*(?:docs?|lint…"], learn: "None of this was ever committed, so git alone couldn't have brought it back. The step you left is kept too." },
  { n: 5, kind: "think", title: "The real cause", typed: 'git trail think "The docs command was never picked. What it picks is a link: this guide writes links in backticks, and we take anything in backticks for a command."', out: "Kept.", learn: "This is the sentence a reviewer needs most. A diff can't say it." },
  { n: 6, kind: "pass", title: "It passes", typed: RUN, out: "[trail] It passes now. What did it: git trail green", file: FILE, came: ["const LINK = /<[\\w./]*:|<https?:/;", "… && !ONE.test(c) && !LINK.test(c))"], learn: "git trail green shows only the lines between the last failure and the pass. Here that's two places in one file." },
  { n: 7, kind: "small", title: "Nothing extra", typed: "git trail smallest", out: `Trying the test without each of 2 changes. Your files are kept and put back.
  needed  contributing-facts.ts:206  const LINK = /<[\\w./]*:|<https?:/;
  needed  contributing-facts.ts:212  const runs = cmds.filter((c) => …

The test needs a change in every one of these places. Parts of a single line weren't tried.`, learn: "It takes each change out, runs the test again, and puts it back. Anything the test doesn't miss either goes, or needs a test of its own." },
];
export const SHARED = {
  lines: [
    ["First guess", "It suggests the docs command, because that one comes first in the guide."],
    ["Saw it fail", "expected 'tox', got 'tox <https://tox.readthedocs.io>'"],
    ["Then it passed", "after 2 failed runs of 3."],
    ["What was wrong", "The docs command was never picked. What it picks is a link: this guide writes links in backticks, and we take anything in backticks for a command."],
    ["Smallest version", "both places need their change, checked by taking each one out."],
  ],
  ask: [
    "You first thought “It suggests the docs command, because that one comes first in the guide.” What showed you it was more than that?",
    "The test began to pass with contributing-facts.ts:206, const LINK = /<[\\w./]*:|<https?:/;. Why does that fix it?",
    "After step 3 the test failed in the same way as before. What did that tell you?",
  ],
};
export const INSTALL = `mkdir -p ~/.local/bin && curl -fsSLo ~/.local/bin/git-trail \\
  https://raw.githubusercontent.com/charan-rathore/IntelliRAG/main/integrations/trail/git-trail
chmod +x ~/.local/bin/git-trail
git trail help`;
