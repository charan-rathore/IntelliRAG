# Is a "good first issue" free?

An unassigned issue with that label looks like an invitation. We counted how many already have somebody's pull request open.

**83 of 194 did (43%)**, on 1 January 2027. One project, Airflow, has 87 of the 194. Without it, it's 40 of 107 (37%).

**How.** We asked GitHub's issue search for 25 well-known projects, picked by hand: open issues, nobody assigned, labelled "good first issue", "good-first-issue", "E-easy" or "easy". 13 of the 25 had any. For each issue GitHub links to a pull request, we opened the page and counted it as taken only if a linked pull request is open. Drafts count as open.

**What it can't tell you**

- Only links GitHub knows about are counted. A pull request that never names its issue, or an issue somebody claimed in the comments, isn't in the 83.
- Some of those pull requests are abandoned. The issue may be worth picking up, after asking the person who started.
- One day, 13 projects. Several of them have only one such issue.

`node eval/first-issues/score.mjs` prints every project, and [the counts](2027-01-01.json) list each issue, so any of them can be checked.
