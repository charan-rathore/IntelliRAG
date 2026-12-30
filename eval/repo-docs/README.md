# Can a small model find the right line in a whole repo's docs? No

34 titles of real issues, as people typed them, in projects whose docs are in the repo. `answer` is a pattern for the line that settles it, found by searching the docs by hand. Null means the docs `/ask` reads don't cover it.

**Written down before the run, 30 December 2026.** Words shortlist 40 sections. ms-marco-MiniLM-L-6-v2 puts them in order, then picks the best paragraph or example in its first section. It answers only if both score 0 or more. Otherwise it says no. The rule was chosen on 26 other questions.

It ships if, on these 34, it gets at least 4 more right than today, quotes no more wrong lines, and says no correctly at least as often, give or take one.

## The result

| | Today | With the model |
| --- | ---: | ---: |
| Right line, of 26 | **12** | 7 |
| Wrong line | 8 | 9 |
| Said no when the docs don't cover it, of 8 | **6** | 3 |

**It isn't shipped.** It fails all three parts of the rule. It scores a section high when it shares the question's subject, even if it doesn't answer: "How to install ripgrep in atom editor" got ripgrep's install page at 4.1.

**It looked good first.** On the 26 questions the rule was chosen on, right lines went from 5 to 11 of 20 and wrong ones from 11 to 3. But some of those questions were there because we had just watched them fail, which made today's reader look worse than it is. On 13 frozen questions from [their-docs](../their-docs/README.md), it got 5 right against 3. Only the 34 here were strangers' questions nobody had looked at.

**Worth knowing.** The model's first three sections hold the answer for 19 of 26, and words alone for 16. Its first section does for 15, words 16. So it could help someone choose between a few sections, but not pick one.

This is also the first count for `/ask` over whole repos: 12 of 26 right, and 6 of 8 right noes.

## What the run turned up

Scrapy's `docs/news/` and Celery's `docs/history/changelog-*` were read as docs, so "how to rename project" was answered from a changelog. Both are skipped now. Same questions: 12 right, 7 wrong instead of 8, still 6 of 8 noes. Scrapy's docs are 27% smaller to download and Celery's 52%.

The docs came from shallow clones, the same 100 files the page reads. One person wrote the patterns, and a match isn't always a good answer.
