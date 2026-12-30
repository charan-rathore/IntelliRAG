# Can a small model find the right line in a whole repo's docs?

34 titles of real issues, as people typed them, in projects whose docs are in the repo. `answer` is a pattern for the line that settles it, found by searching the docs by hand. Null means the docs `/ask` reads don't cover it.

**Written down before the run, 30 December 2026.** Words shortlist 40 sections. ms-marco-MiniLM-L-6-v2 puts them in order, then picks the best paragraph or example in its first section. It answers only if both score 0 or more. Otherwise it says no. The rule was chosen on 26 other questions.

It ships if, on these 34, it gets at least 4 more right than today, quotes no more wrong lines, and says no correctly at least as often, give or take one.
