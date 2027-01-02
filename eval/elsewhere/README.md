# Is the bug in another project?

A bug is reported where somebody met it. The code that broke can be in a package that project only uses, and a fix sent to the wrong project can't land. This measures how much the report alone can say about that.

**What was compared.** Closed issues that maintainers labelled as somebody else's bug (`upstream`, `third party`, `external`), against issues from the same projects that a pull request there closed. At most eight per project, all with `site-packages` or `node_modules` in the report. Half of the projects were used while building and the other half only afterwards.

| Held back | Fixed elsewhere | Fixed here |
| --- | ---: | ---: |
| Issues | 353 | 180 |
| With a stack trace | 140 | 102 |
| The trace stops in another package | 89 (64%) | 37 (36%) |
| Its address is known from npm or PyPI | 74 | 32 |
| The same error is reported in that project | 23 | 6 |

**What it means**

- Where a trace stops is a hint, not a verdict. One in three bugs that were fixed here stop somewhere else too, because this project was calling the package wrong. So the page says both.
- When the package's own issues have the same error, it's worth reading. Going by the titles, about half of the 29 held-back matches are the same bug. The rest say the same words for another reason, like a dropped connection. So the page says "the same error", never "the same bug".
- Most bugs that belong elsewhere have no trace at all (213 of 353), and then it says nothing, unless the report links to the other project.

**What lost.** Searching all of GitHub for issues that mention this one found something for 3 of 25 that belonged elsewhere and 3 of 12 that didn't. It isn't used.

After the first look at the held-back half, one rule got stricter: a piece of an error has to be five words long, not four, before it counts as the same. The numbers above are from after that change.

Run it again: `npx tsx scripts/elsewhere-eval.ts` from `web/`. Every match is in [results.json](results.json).
