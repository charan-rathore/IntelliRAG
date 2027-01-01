# Was something like this fixed before?

An issue is written in a user's words, and those often appear nowhere in the code. Somebody may have fixed its neighbour before, though, and said so in the commit. So for one issue we read the project's last 600 commit messages, take the eight that sound most like it, and look at which files they changed.

**It's a small help, and most useful as an example to copy.** On 53 bugs in seven projects we ran once, at the end, the right file was among the five we list for 38 instead of 35. For 21 of them, one of the three past changes we show had touched the file that needed the fix.

| | Bugs | Right file first | In five | Better / worse | A shown change touched it |
| --- | ---: | ---: | ---: | ---: | ---: |
| SymPy, used to build it | 77 | 35 → 34 | 51 → 52 | 5 / 2 | 13 |
| django, pytest, scikit-learn, sphinx, looked at while choosing | 170 | 68 → 71 | 96 → 107 | 19 / 7 | 52 |
| **requests, astropy, xarray, matplotlib, flask, pylint, seaborn, run once** | 53 | 23 → 22 | 35 → 38 | 4 / 2 | 21 |

The bugs are SWE-bench Lite's. "Before" is [what the finder lists today](../issue-finder/README.md). The code that is scored is the code that runs: [`like-this.ts`](../../web/src/lib/like-this.ts).

**What changes on the page.** Files the report itself points at stay where they are. Only the weak leads, the ones that share a word with the title, give way. That matters because listing more of our own guesses didn't help: eight instead of five found two more of the 170.

**What lost**

- Mixing both lists by rank. On 600 messages it moved as many bugs down as up (14 and 14 of the 170).
- Going by past changes alone: the right file first for 36 of the 170, against 68.

**What it can't tell you**

- It doesn't put the right file first more often. Read the first lead the issue gives you before these.
- Reading 2,000 messages finds a bit more, but would cost a visitor twenty of their sixty lookups an hour. Six hundred costs six, kept for ten minutes, and the files cost eight more.
- All of these are Python projects, and older ones with careful commit messages. One that writes "fix bug" will get less.

Run it: `cd web && npx tsx scripts/like-this-eval.ts <swebench_lite_all_evaluations.json> <folder of bare clones> --write`. The commits are in the script.
