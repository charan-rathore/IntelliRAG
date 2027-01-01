# Which test goes with this file?

Somebody is about to change one file. Which test should they open? Reviewers ask for this all the time, in words like "can you find existing tests to put this next to", and a newcomer can't know.

**The project's own history names the right test first 54% of the time. Its name alone does 33%.** In the first three it's 66%. That's 2,830 changes in six projects we hadn't used while building it. It was better on 630 of them and worse on 37.

| | Changes | By name | By history, first | By history, in three | Better / worse |
| --- | ---: | ---: | ---: | ---: | ---: |
| pytest | 600 | 51% | 62% | 73% | 83 / 17 |
| vite | 400 | 28% | 40% | 55% | 64 / 18 |
| click | 149 | 28% | 54% | 70% | 43 / 3 |
| sphinx | 323 | 40% | 53% | 62% | 44 / 3 |
| scrapy | 712 | 52% | 63% | 74% | 99 / 18 |
| ripgrep | 59 | 2% | 36% | 54% | 20 / 0 |
| *held back:* pandas | 1,121 | 12% | 38% | 53% | 309 / 10 |
| jupyterlab | 430 | 44% | 52% | 66% | 47 / 13 |
| eslint | 436 | 74% | 88% | 92% | 65 / 6 |
| prettier | 205 | 1% | 12% | 22% | 22 / 0 |
| celery | 632 | 48% | 76% | 85% | 184 / 8 |
| starship | 6 | 0% | 50% | 50% | 3 / 0 |

**How.** For each change that landed with one to three source files and a test that already existed, we hide everything but the first source file. The guess may read only the ten commits to that file before it, which is what the site asks GitHub for. It's right when the change really touched that test. "By name" is the guess the site made until now, and it still gets one vote. The code that is scored is the code that runs: [`past-fixes.ts`](../../web/src/lib/past-fixes.ts).

**What it can't tell you**

- Only changes that came with a test are counted. It can't say whether yours needs one.
- "Better" and "worse" are about the first guess.
- The six held-back projects were scored more than once: first without the name's vote, then with it. The weights were fixed on the other six and not changed.
- In a project like Prettier, where tests live in hundreds of small folders, it's still wrong most of the time.
- Files moved long ago start a new history. Starship has six changes here, so its row says nothing.

`cd web && node --import tsx scripts/which-test-eval.ts /tmp/which-test` downloads the histories and prints the table.

## What we tried first, and dropped

We read 2,094 review comments from eight projects, hoping that what a project's reviewers ask for most would tell the next newcomer what to expect. We sorted the 351 written by maintainers to people from outside into eleven kinds, by pattern. The kinds a project asked for most in the older half matched the newer half on 21 of 42 pull requests. A general list, the same for everybody, matched 23 of 42. So there is no page called "what reviewers here always ask".

What did stand out was how many of the comments were about files: a test in the wrong place, a page that also needed the change, a file that shouldn't be there. That's where this came from.
