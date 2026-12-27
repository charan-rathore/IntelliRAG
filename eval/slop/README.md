# Can anything tell slop from a newcomer?

We wanted a filter for the pull requests that wear maintainers out. Before writing one we built a benchmark, and most of what people swear by failed it.

**The two sides.** 1,274 closed pull requests that maintainers themselves labelled as slop or spam in 2026, and 795 merged ones from the same 14 projects. Only each person's first three in a project count, so regulars don't stand in for newcomers. Every project weighs the same.

**The two scores.** How much of the labelled work a rule flags, and how much of the merged work. A rule that can't tell gets the same number twice.

| Rule | Labelled | Merged | Projects that agree |
| --- | --- | --- | --- |
| **Somebody already tried this issue** \* | **54%** | **14%** | **9 of 9** |
| The author reported the bug too \* | 6% | 25% | 6 of 9 |
| Names no issue | 56% | 68% | 8 of 13 |
| Has an em dash | 19% | 12% | 10 of 13 |
| Three headings or more | 46% | 42% | 7 of 13 |
| Description over 350 words | 17% | 17% | 6 of 13 |
| Says an AI helped | 16% | 18% | 8 of 13 |
| Has an emoji | 9% | 12% | 6 of 13 |

\* Of the ones that name an issue: 427 labelled, 292 merged.

```bash
python3 eval/slop/measure.py cache/    # about 20 minutes the first time, then instant
```

To test your own idea or tool, add one line to `RULES`.

## What it says

- **Slop is late, not ugly.** It turns up on issues other people have already been through.
- **Good newcomers often fix what bit them.** They're four times as likely to have reported the bug themselves. Asking that somebody else confirms it first would turn those people away. We expected the opposite.
- **The usual tells flag good work about as often as bad.**

## If you're choosing an issue

The same data answers a newcomer's question: is an issue still worth taking when somebody tried and was closed? Every closed pull request that names an issue, from people's first three in a project since September 2025:

| Other people who tried and were closed | Merged |
| --- | --- |
| Nobody | 357 of 968, 37% |
| One | 20 of 187, 11% |
| Two or more | 10 of 367, 3% |

With every project weighing the same it's 33% against 6%, and lower in 10 of 10. It doesn't say why. Some of those issues are hard, some aren't wanted, and some were fixed another way, which is what the closed pull requests will tell you. So read them first. The [issue finder](https://intellirag-live-own-track.vercel.app/issues) does the looking.

## What else we tried

From the diffs of 820 pull requests in the same projects. None of these singles out slop:

| | Labelled | Merged |
| --- | --- | --- |
| Changes code, brings no test | 39% | 33% |
| Of those that change code: only adds a small guard, like a null check | 4% | 5% |
| Of those with tests: uses mocks | 16% | 32% |
| Of those with tests: calls private functions | 20% | 20% |

The second one matters. Maintainers say much of the load is [fixes for bugs that can't happen](https://x.com/andimarafioti/status/2133510331569983967), and we can't spot those from the code. The Go team [asks the author](https://go.dev/blog/llm-era) whether the impact is real or hypothetical. We think that's right: it needs a person to answer.

## What fooled us

- **Three or more open at once** looked like the answer: 23% against 3%. We had picked the merged ones partly for being by people with few pull requests. Compared at the same stage it's 4% against 2%, and regular contributors do it 43% of the time.
- **One project** supplies half the labelled work that names an issue. Counted by pull request, "already tried" is 62% against 15%. That's why every project now weighs the same.
- **Another project** had labelled work built on a branch from another age, which made slop look ten times as big. We left it out.

## What we can't say

- Labels are what a maintainer thought that day. Many give no reason, and a merged pull request isn't always a good one.
- Popular, easy issues attract both slop and repeat attempts, so being the sixth to try isn't a fault in itself.
- About two thirds name no issue, on both sides. Nothing here helps with those.
- So nothing we ship closes, labels or scores a pull request. [The action](../../integrations/prove/) shows a maintainer the earlier attempts, which they would otherwise have to search for.

## Names in the description

We also ran our [answer checker](../../crates/proofread/) over 263 descriptions, at each pull request's own commit. Of 1,848 names of files, functions and options, 1,781 exist, 13 were removed by the change, 31 we couldn't settle and 23 weren't there. Most of those 23 belonged to a library. Two pull requests described an edit to something that isn't in the code. That's too rare to be worth a check on every pull request, so we didn't add one.

## What to watch once it runs

A project trying the action should count, for a month: how often it says something the reviewer didn't know, how often it's wrong, and how often a newcomer's good pull request gets a warning. If the last one is above one in twenty, turn it off and tell us.

## Read alongside

- Raskin, Devroey and Vanderose, [An Empirical Study of Maintainer-Identified AI Slop Pull Requests](https://arxiv.org/abs/2611.15159) (2026). Duplicates and work already done are among the reasons maintainers give.
- Rahman and others, [Plausible Is Not Enough](https://arxiv.org/abs/2610.21144) (2026). Reviewers want unverified claims made visible, and less trust placed in tests that merely pass.
- Afroz and others, ["AI Slop is DDoSing Open Source"](https://arxiv.org/abs/2607.04003) (2026). Quick defences protect reviewers and shut newcomers out.
- Xu and Jiang, [Performance without Slop](https://www.weco.ai/blog/performance-without-slop) (2026). Of 522 pull requests from their agent, maintainers merged 286, and pushed back mostly on readability and design.
