# What does slop look like?

Not like much. We wanted a filter for the pull requests that wear maintainers out, so we measured what sets them apart before writing one.

**The two sides.** Closed pull requests that maintainers themselves labelled as slop or spam in 2026, and merged ones from the same 14 projects. Only each person's first three in a project count, so regulars don't stand in for newcomers.

## What worked

| Of the ones that name an issue | Labelled as slop (427) | Merged (292) |
| --- | --- | --- |
| **Somebody else had already tried that issue** | **62%** | **15%** |
| Somebody else's attempt was still open | 17% | 5% |

It holds in all 9 projects with at least five on each side. `python3 eval/slop/measure.py cache/` repeats it in about ten minutes.

## What didn't

These are the rules people usually write. We read 820 diffs from the same projects (507 labelled, 313 merged):

| | Labelled | Merged |
| --- | --- | --- |
| Names no issue | 42% | 47% |
| Changes code, brings no test | 39% | 33% |
| Description over 350 words | 16% | 13% |
| Adds over 80 lines, removes almost none | 17% | 14% |

"No issue or no test" flags 65% of the slop and 65% of the good work. A filter built on it is a coin toss that lands on newcomers.

## What fooled us

- **Three or more open at once** looked like the answer: 23% against 3%. We had picked the merged ones partly for being by people with few pull requests. Compared at the same stage, it's 4% against 2%, and regular contributors do it 43% of the time.
- **Saying that AI helped** looked like a sign of good work: 17% of merged ones against 6%. Almost all of that came from half the projects, so it says something about those projects.
- **One project** had labelled pull requests built on a branch from another age, which made slop look ten times as big. We left it out.

## What we can't say

- Labels are what a maintainer thought that day. Many give no reason, and a merged pull request isn't always a good one.
- Popular, easy issues attract both slop and repeat attempts, so being the sixth to try isn't a fault in itself.
- An issue nobody named can't be looked up. That's two thirds of both sides.
- So this never closes, labels or scores anything. It shows a maintainer the earlier attempts, which they would otherwise search for.

## Names in the description

We also ran our [answer checker](../../crates/proofread/) over 263 descriptions, at each pull request's own commit. Of 1,848 names of files, functions and options, 1,781 exist, 13 were removed by the change, 31 we couldn't settle and 23 weren't there. Most of those 23 belonged to a library. Two pull requests described an edit to something that isn't in the code. That's too rare to be worth a check on every pull request, so we didn't add one.

## What to watch once it runs

A project trying [the action](../../integrations/prove/) should count, for a month: how often it says something the reviewer didn't know, how often it's wrong, and how often a newcomer's good pull request gets a warning. If the last one is above one in twenty, turn it off and tell us.

## Read alongside

- Raskin, Devroey and Vanderose, [An Empirical Study of Maintainer-Identified AI Slop Pull Requests](https://arxiv.org/abs/2611.15159) (2026). Duplicates and work already done are among the reasons maintainers give.
- Rahman and others, [Plausible Is Not Enough](https://arxiv.org/abs/2610.21144) (2026). Reviewers want unverified claims made visible, and less trust placed in tests that merely pass.
- Afroz and others, ["AI Slop is DDoSing Open Source"](https://arxiv.org/abs/2607.04003) (2026). Quick defences protect reviewers and shut newcomers out.
