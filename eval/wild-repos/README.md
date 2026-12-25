# Repos nobody chose

A maintainer asked `/ask` for the latest version of his own C++ project and got a line about its updater. The version was in `CMakeLists.txt`, which `/ask` never read. So we drew 34 more public repos at random, by language and star band, and asked each one what newcomers ask.

**Eight usual questions, 35 repos, 280 answers**

| | Before | After |
|---|---:|---:|
| Right, or a no where nothing in the repo says it | 39% | **94%** |
| Said no although it's there | 29 | 12 |
| Wrong, stated as the answer | 142 | **6** |

The eight: latest version, licence, language, dependencies, build from source, install, run the tests, what it does.

**165 issue titles from strangers, word for word**

| Shown as | Now |
|---|---:|
| the answer, with a note that it was found by matching words | 51 |
| the closest line, because the docs don't answer it directly | 70 |
| a no, with similar issues | 44 |

**Eight questions about contributing, 43 repos, 344 answers** (25 December 2026: these 35, plus Django, KServe, pytest, Scrapy, tokio, urwid, Vite and Zulip)

Which branch, is there a CLA, is AI help allowed, how to run the linter, how to run one test, where to ask, changelog entry, ask first?

These used to be answered by word search, which offered "None of these is essential for a pull request" for the branch, a line about crashes for "Stack Overflow", and Django's page on GPG keys for the CLA. They are now read from the contribution guide and the pull request form ([`contributing-facts.ts`](../../web/src/lib/contributing-facts.ts)). About three in ten get an answer; the rest get a no that says what to do instead. There is no score yet: we read every answer given and fixed the wrong ones, but nobody has checked all the noes, and the rules were written against these same repos.

**What changed.** Facts about a project are read from the file that holds them (`project-facts.ts`) and quoted with its line. A quote that covers little of the question is no longer called an answer.

**What still goes wrong**

- Questions in someone's own words. We read the ones shown as answers for two thirds of the repos (33): about 12 really answer. That is why those carry a note and similar issues. "How to use metrics" shares every word with a line about something else.
- We tried a small meaning model (28 MB, runs in the browser) on 122 of these pairs. It told right from wrong worse than word matching did: AUC 0.60 against 0.78. It isn't used.
- The six wrong ones are listed by `--misses`.

**How far to trust it.** One person's labels, checked against the files. The rules were written against the first group and one maintainer's repo. The second and third groups were unseen when first run, and scored about 87% each; the mistakes found there were then fixed, so 94% is no longer a blind score. GitHub's own answers (newest release, last commit) aren't part of this.

```sh
cd web && npx tsx scripts/wild-repos-eval.ts --repos ~/wild --clone --misses
```

## Check an answer, on the same repositories

`web/scripts/check-wild-eval.ts` reads true statements out of each repository, changes one detail in each, and asks whether the checker can tell them apart: 3,335 statements on 25 December 2026.

| Statement about | True ones confirmed | False ones caught |
| --- | --- | --- |
| a file | 384 of 384 | 382 of 383 |
| a line in a file | 384 of 384 | 382 of 384 |
| a function | 384 of 384 | 384 of 384 |
| which file a function is in | 384 of 384 | 382 of 384 |
| a command | 15 of 15 | 15 of 15 |
| a quotation | 115 of 117 | 115 of 117 |

The false ones it lets through get no mark, or point into a minified file it doesn't read. It checks that things exist. It can't tell whether an explanation of them is right.
