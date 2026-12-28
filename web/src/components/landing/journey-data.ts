import { TRAIL } from "./issue-data";

/** One real bug, from the week it was reported to the day it was merged. The issues, the docs line, the code and the change are pytest's own (issue 8317, code at bbea18d). */
export const WEEK: Array<{ n: number; title: string; why?: string }> = [
  { n: 8328, title: "Session fixture is being activated second time", why: "a question" },
  { n: 8313, title: "pytest could do a better job printing fixture selection info", why: "a proposal, ask first" },
  { n: TRAIL.number, title: TRAIL.title.map((t) => t.text).join("") },
  { n: 8330, title: "TypeError: unhashable type: 'PosixPath' when collecting conftest", why: "waiting for more details" },
  { n: 8266, title: "main() -o parsing", why: "a question" },
];

export const ASKED = {
  question: "How long are old temporary directories kept?", file: "doc/en/builtin.rst", files: 220,
  lines: [[171, "Return a temporary directory path object which is unique to each test"], [172, "function invocation, created as a sub directory of the base temporary"], [173, "directory."], [174, ""], [175, "By default, a new base temporary directory is created each test session,"], [176, "and old bases are removed after 3 sessions, to aid in debugging. If"], [177, "``--basetemp`` is used then it is cleared each session. See :ref:`base"]] as Array<[number, string]>,
  hit: [175, 176] as [number, number],
};

export const CODE = {
  file: TRAIL.leads[0]!.path, line: 118,
  rows: [[113, "temproot = Path(from_env or tempfile.gettempdir()).resolve()"], [114, "user = get_user() or \"unknown\""], [115, "# use a sub-directory in the temproot to speed-up"], [116, "# make_numbered_dir() call"], [117, "rootdir = temproot.joinpath(f\"pytest-of-{user}\")"], [118, "rootdir.mkdir(exist_ok=True)"], [119, "basetemp = make_numbered_dir_with_cleanup("]] as Array<[number, string]>,
};

/** A command, cut into the parts worth explaining. */
export type Command = { parts: Array<[text: string, means: string]>; does: string };
export const COMMANDS: Command[][] = [
  [{ parts: [["git clone", "Copy a whole project, with its history."], ["https://github.com/you/pytest", "Your own copy on GitHub, made with the Fork button."]], does: "Bring the project to your computer." }],
  [{ parts: [["git switch", "Move to another line of work."], ["-c", "Create it, because it doesn't exist yet."], ["fix-tmpdir", "Any name you like. Say what it's for."]], does: "Start your own line of work. Nothing you do here can break main." }],
  [{ parts: [["pytest", "Run the project's tests."], ["testing/test_tmpdir.py", "Only this file, so it takes seconds."]], does: "Run it before you change anything. Your new test should fail." }],
  [
    { parts: [["git add", "Choose what goes into the next save."], ["src/_pytest/tmpdir.py testing/test_tmpdir.py", "The fix and its test. Nothing else."]], does: "Pick the files you meant to change." },
    { parts: [["git commit", "Save a step in the history."], ["-m", "With this message."], ["\"Use a safe name when the username isn't one\"", "What changed and why, for whoever reads it next year."]], does: "Save them as one step." },
    { parts: [["git push", "Send your steps to GitHub."], ["-u", "Remember where, so next time it's only git push."], ["origin", "Your copy on GitHub."], ["fix-tmpdir", "The line of work to send."]], does: "Then open the pull request." },
  ],
];
