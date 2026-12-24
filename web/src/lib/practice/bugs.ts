/**
 * Twelve bugs from projects people use, each shown as it was the day before it was fixed.
 * The words are ours. The code, the fix and the test come from the project's own history
 * through scripts/practice-code.ts, so nothing on the page is a made-up exercise.
 */
export type Bug = {
  id: string; repo: string; sha: string; issue: number; language: "Python" | "TypeScript" | "Go" | "Rust"; level: 1 | 2 | 3;
  /** The file, and the lines shown, numbered as they were before the fix. */
  file: string; from: number; to: number;
  /** Lines that count as finding it. */
  at: number[];
  /** The test that came with the fix: its file, a line it starts on, and how many lines to show. */
  test: { file: string; starts: string; lines: number };
  title: string; report: string; sees: string;
  /** From "which part" to "which line". Each one gives away a little more. */
  hints: [string, string, string];
  /** What to say about a sensible wrong guess. */
  near: Record<number, string>;
  why: string; habit: string;
};

export const BUGS: Bug[] = [
  {
    id: "vite-17467", repo: "vitejs/vite", sha: "ef0dc17ada", issue: 17467, language: "TypeScript", level: 1,
    file: "packages/vite/src/node/utils.ts", from: 131, to: 151, at: [141],
    test: { file: "packages/vite/src/node/__tests__/utils.spec.ts", starts: "should not match node_modules as part", lines: 6 },
    title: "Name your project folder badly and Vite breaks",
    report: "Someone kept their project in a folder called node_modules_bug. Vite decided every file in it was an installed package and stopped handling the page's scripts.",
    sees: "/home/me/node_modules_bug/index.html\n→ treated as an installed package",
    hints: [
      "Four small functions here answer yes or no about a path. Only one of them is about installed packages.",
      "Run it in your head on the path in the report. Which part of that path makes it say yes?",
      "It asks whether some letters appear anywhere in the path. A folder name is more than some letters.",
    ],
    near: { 137: "This one looks for an exact name in a list, so a longer name can't slip through.", 149: "This one is careful: it adds the slash before it compares. The broken one forgot to." },
    why: "includes() finds the letters node_modules inside node_modules_bug. The fix asks for a whole folder name, with a slash or the end of the path on each side.",
    habit: "Whenever code checks a path, a web address or a name with includes or startsWith, try one that is slightly longer.",
  },
  {
    id: "pytest-14492", repo: "pytest-dev/pytest", sha: "f976bb67b2", issue: 14492, language: "Python", level: 1,
    file: "src/_pytest/_code/code.py", from: 114, to: 126, at: [124, 125],
    test: { file: "testing/code/test_code.py", starts: "def f5(x, *y, **z):", lines: 6 },
    title: "Ordinary variables show up as arguments",
    report: "pytest can list a function's arguments when a test fails. For functions with *args or **kwargs, it also listed variables that were only created inside the function.",
    sees: "def f(a, b, *args, **kwargs): x = 1; y = 2\nexpected  a, b, args, kwargs\ngot       a, b, args, kwargs, x, y",
    hints: [
      "The last line cuts a list of names at argcount. Too many names came back, so argcount is too big.",
      "A function has at most one *args and one **kwargs. How much should each add?",
      "CO_VARARGS is 4 and CO_VARKEYWORDS is 8. Work out what & gives when the flag is set.",
    ],
    near: { 126: "This is where the extra names come out, but it cuts exactly where argcount says. Who got argcount wrong?", 122: "This is the plain count of normal arguments, and it's right." },
    why: "The & picks out a flag and gives back its value, 4 or 8, not 1. So argcount grew by 12 instead of 2. The fix turns each flag into yes or no first. It also counts keyword-only arguments, which had been left out.",
    habit: "A flag check tells you yes or no. If it ends up inside a sum, look twice.",
  },
  {
    id: "p-queue-190", repo: "sindresorhus/p-queue", sha: "439d512cd9", issue: 190, language: "TypeScript", level: 1,
    file: "source/priority-queue.ts", from: 12, to: 34, at: [14, 15],
    test: { file: "test/test.ts", starts: "priority defaults to 0 when undefined", lines: 10 },
    title: "The default priority doesn't apply",
    report: "The docs say a task without a priority gets 0. When someone passed priority: undefined, tasks ran in a strange order instead of the order they were added.",
    sees: "queue.add(task, {priority: undefined})\n→ tasks run out of order",
    hints: [
      "The sorting lower down is fine when every priority is a number. Is it always one?",
      "Look at how the default and the caller's options are put together, and which goes last.",
      "Try it on {priority: 0, ...{priority: undefined}}. What is priority now?",
    ],
    near: { 24: "This comparison is where things go wrong, because undefined >= 0 is false. But the undefined came from further up.", 31: "The maths here is right for numbers. It's being handed something that isn't one.", 19: "This only copies the value. It was already lost by now." },
    why: "Spreading copies every key, including ones set to undefined, so the 0 was overwritten. The fix uses a destructuring default, which does step in for undefined.",
    habit: "Defaults followed by a spread only cover missing keys. If callers can pass undefined, they aren't covered.",
  },
  {
    id: "pytest-14474", repo: "pytest-dev/pytest", sha: "984cabfacc", issue: 14474, language: "Python", level: 1,
    file: "src/_pytest/mark/expression.py", from: 97, to: 113, at: [105],
    test: { file: "testing/test_mark_expression.py", starts: "assert evaluate(r'\\nfoo\\n and mark", lines: 3 },
    title: "A backslash in the wrong place gets blamed",
    report: "pytest lets you pick tests with a small expression. A backslash isn't allowed inside quotes, but it is fine in a test's name. pytest refused expressions where the quotes were clean and only the name had one.",
    sees: "pytest -k 'test\\nfoo\\n and mark(x=\"y\")'\nERROR: escaping with \"\\\" not supported",
    hints: [
      "The error message appears once in this code. Start there and look at what decides it.",
      "Two names matter: input is the whole expression, value is just the quoted part.",
      "The rule is about the quoted part. Which of the two is being searched?",
    ],
    near: { 98: "Searching the whole input is right here: it's looking for the closing quote from a set position.", 108: "This moves too, once the real line is fixed. What decides whether we get here at all?", 104: "This is correct: it cuts out exactly the quoted part. Now see who should be using it." },
    why: "The check searched the whole expression, so a backslash anywhere raised the error. The fix searches value, the quoted part, and adjusts the reported position to match.",
    habit: "When a function holds both the whole and a piece of it, check every line uses the one it means.",
  },
  {
    id: "p-queue-255", repo: "sindresorhus/p-queue", sha: "22edad49b4", issue: 255, language: "TypeScript", level: 2,
    file: "source/index.ts", from: 303, to: 329, at: [321, 322],
    test: { file: "test/basic.ts", starts: "queue.on('active', () => {", lines: 12 },
    title: "One at a time, except when it's two",
    report: "With concurrency set to 1, only one task should run at once. If you added another task from inside the queue's own 'active' event, two ran together.",
    sees: "concurrency: 1\ntasks running at the same time: 2",
    hints: [
      "The limit is checked at the top of the block. The question is when the running task starts to count.",
      "emit doesn't wait for later. Every listener runs right there, before the next line.",
      "A listener that adds a task comes straight back into this function. Has the first task started by then?",
    ],
    near: { 309: "This check is right, but it can only count tasks that have started. Which one hasn't yet?", 310: "Taking the task off the queue is fine. It's waiting to be started." },
    why: "The event went out before the task was started, so the queue still looked empty to anyone listening. Swapping the two lines starts the task first.",
    habit: "Finish changing your own state before you call code you don't control: events, callbacks, hooks.",
  },
  {
    id: "vite-23575", repo: "vitejs/vite", sha: "574d5e3519", issue: 23575, language: "TypeScript", level: 2,
    file: "packages/vite/src/node/utils.ts", from: 1437, to: 1466, at: [1449],
    test: { file: "packages/vite/src/node/__tests__/config.spec.ts", starts: "expect(defaults.server.hmr).toEqual", lines: 2 },
    title: "Settings leak from one config into the next",
    report: "Two configs were built from the same defaults. A port set in the first one turned up in the second, and in the defaults themselves.",
    sees: "first  = merge(defaults, {port: 3000})\nsecond = merge(defaults, {protocol: 'wss'})\n→ second has port 3000 too",
    hints: [
      "Something here writes to an object that belongs to the caller. Find the two objects that get written to.",
      "One of them is copied before it's changed. Compare the line that makes each.",
      "a = b || {} only makes a new object when b is missing.",
    ],
    near: { 1438: "This one makes a copy with { ... } before changing it. The other object should do the same.", 1451: "This writes to hmrProxy, which is the harm. Where did hmrProxy come from?", 1465: "Putting the result back is fine. The caller's object was already changed by now." },
    why: "hmrProxy was the caller's own object under another name, so defining properties on it changed the defaults. The fix copies it first: { ...hmrConfig }.",
    habit: "Before a function changes an object, ask who else is holding it.",
  },
  {
    id: "click-3019", repo: "pallets/click", sha: "812b8000f7", issue: 3019, language: "Python", level: 2,
    file: "src/click/termui.py", from: 136, to: 158, at: [141, 144],
    test: { file: "tests/test_utils.py", starts: "Prompt to stdin with no suffix\", prompt_suffix", lines: 4 },
    title: "A space you asked not to have",
    report: "click.prompt can end its question with any text you like. Asking for no ending at all still printed a space before the cursor.",
    sees: "click.prompt(\"test\", prompt_suffix=\"\")\nexpected  testfoo\ngot       test foo",
    hints: [
      "The question is printed in two parts here. Follow what each part prints.",
      "The first part takes spaces off the end. The second puts something back.",
      "What does the second part print when there was no space to begin with?",
    ],
    near: { 156: "The text is put together correctly here, with no ending. It's printed wrongly afterwards.", 137: "This only picks hidden or visible typing." },
    why: "The code always printed one space at the end, whether or not the text had one. The fix prints everything but the last character, then that last character, so the text comes out exactly as it was.",
    habit: "If code takes something off and puts a fixed thing back, try it on input that never had it.",
  },
  {
    id: "ripgrep-2990", repo: "BurntSushi/ripgrep", sha: "4df1298127", issue: 2990, language: "Rust", level: 2,
    file: "crates/globset/src/pathutil.rs", from: 5, to: 22, at: [10],
    test: { file: "tests/regression.rs", starts: "This used to ignore the glob given", lines: 3 },
    title: "ripgrep ignores a folder that ends in a dot",
    report: "ripgrep can skip folders by name. A pattern for a folder called asdf. (with the dot) did nothing, and its files were still listed.",
    sees: "rg --files -g '!asdf./'\n→ still lists asdf./foo",
    hints: [
      "This function gives back a path's last name, or None for special cases. None means the pattern never gets to compare.",
      "The comment lists the special cases: . and .. on their own. Does the code check for those?",
      "It looks at one byte. How many names end in that byte?",
    ],
    near: { 13: "Finding the last slash is right, and it handles paths with no slash too.", 15: "This cuts the name out correctly, if the code ever gets this far." },
    why: "Any path whose last byte was a dot returned None, which includes ordinary names like asdf. The fix takes the name first, then compares it with .. as a whole.",
    habit: "A comment and its code can disagree. Read the comment as a promise, then test the code against it.",
  },
  {
    id: "pytest-14189", repo: "pytest-dev/pytest", sha: "4b9e03a813", issue: 14189, language: "Python", level: 3,
    file: "src/_pytest/logging.py", from: 578, to: 592, at: [588, 592],
    test: { file: "testing/logging/test_fixture.py", starts: "with caplog.filtering(no_capture_filter)", lines: 7 },
    title: "The filter that leaves early",
    report: "caplog.filtering hides log messages inside a with block. Using the same filter in a block inside a block made the outer one stop working early.",
    sees: "with filtering(f):\n    with filtering(f): ...\n    log(\"hidden?\")   → it shows",
    hints: [
      "Walk through it twice, once for each block, and write down which filters are on after every step.",
      "Adding a filter that's already on does nothing. What does taking it off do?",
      "The inner block takes away something it never added.",
    ],
    near: { 590: "This is where your code runs. Whatever is wrong happens just before or just after it.", 591: "finally is right: clean-up has to happen even if a test fails. Look at what it cleans up." },
    why: "The filter list holds each filter once, so the inner block added nothing, then removed the outer block's filter. The fix remembers whether the filter was already there and leaves it alone if so.",
    habit: "Clean-up should undo only what you did. Try every begin and end pair nested inside itself.",
  },
  {
    id: "pytest-719", repo: "pytest-dev/pytest", sha: "3fc824a62c", issue: 719, language: "Python", level: 3,
    file: "src/_pytest/mark/structures.py", from: 165, to: 185, at: [173, 174],
    test: { file: "testing/python/metafunc.py", starts: "String with trailing comma: should behave", lines: 5 },
    title: "The comma that did nothing for ten years",
    report: "In Python a trailing comma makes a tuple: \"arg,\" should mean the same as (\"arg\",). In pytest's parametrize it didn't, and tests received the whole tuple. Reported in 2015, fixed in 2026.",
    sees: "parametrize(\"arg,\", [(\"a\",)])\nexpected  arg = \"a\"\ngot       arg = (\"a\",)",
    hints: [
      "force_tuple decides whether a value is passed whole or unpacked. When should it be on?",
      "Follow \"arg\" and \"arg,\" through the split. What does each become?",
      "After the split they look the same. The comma was thrown away before anyone looked at it.",
    ],
    near: { 176: "Names given as a real tuple take this path, and they work. The text version should match it.", 185: "This only passes force_tuple along. It was already wrong." },
    why: "Splitting on commas and dropping the empty piece made \"arg,\" and \"arg\" identical. The fix looks for the trailing comma before splitting.",
    habit: "When two inputs should behave differently, find the first line where they become the same.",
  },
  {
    id: "cli-2433", repo: "urfave/cli", sha: "3b4e832cc9", issue: 2433, language: "Go", level: 3,
    file: "command_parse.go", from: 123, to: 146, at: [136],
    test: { file: "command_test.go", starts: "require.NoError(t, cmd.Run(buildTestContext(t), []string{\"app\", \"-\" + name", lines: 3 },
    title: "Flags work in English only",
    report: "A program had a one-letter flag in Hebrew. Tab completion suggested it, but typing it did nothing: it was read as an ordinary word.",
    sees: "app -ש value\n→ -ש is treated as a word, not a flag",
    hints: [
      "Find the place that decides \"this is not a flag\".",
      "In Go, indexing a string gives you a byte. ש takes two of them.",
      "Its first byte alone is a different character, ×, which isn't a letter.",
    ],
    near: { 133: "Comparing one byte is safe here, because a dash is always a single byte.", 145: "Cutting after the dash is fine: it keeps the rest whole.", 125: "This asks whether there is anything after the dash. One byte is just the dash, so it's right." },
    why: "firstArg[1] is the first byte, not the first letter. The fix decodes a whole character before asking whether it's a letter.",
    habit: "Any code that takes one character of someone's text: try it with é, ש and an emoji.",
  },
  {
    id: "cobra-2257", repo: "spf13/cobra", sha: "746ef07158", issue: 2257, language: "Go", level: 3,
    file: "completions.go", from: 316, to: 369, at: [320],
    test: { file: "completions_test.go", starts: "if os.Args[2] != \"x\" {", lines: 3 },
    title: "Pressing Tab rewrites what you typed",
    report: "Cobra runs a program's Tab completion. Afterwards, the list of what the user had typed was changed: the last word had turned into --.",
    sees: "before  [root __complete x]\nafter   [root __complete --]",
    hints: [
      "Something writes \"--\". Find it, then ask whose memory it lands in.",
      "In Go, a slice of a slice is a window on the same array. append writes into that array when there is room.",
      "Follow finalArgs back up. Where does its array come from, and was it ever copied?",
    ],
    near: { 369: "This is where the -- gets written, and most people stop here. The cause is further up: why does this array belong to the caller?", 319: "Reading the last word is fine. Reading never changes anything.", 328: "This hands back part of what it was given. Look at what it was given." },
    why: "trimmedArgs was a shorter window on the caller's array, with room for one more at the end. The append far below wrote -- into that room, on top of the user's last word. The fix copies the list first.",
    habit: "Where a bug shows and where it starts can be fifty lines apart. When you find the first, keep walking back.",
  },
];
