# Which file should a reviewer read first?

Review pages list changed files by name. People read from the top and get tired: in an experiment with 106 developers, a bug in the first file was [64% more likely to be found](https://arxiv.org/abs/2609.22610) than the same kind of bug in the last one. So the order decides what gets looked at properly.

[`order.mjs`](../../integrations/prove/order.mjs) puts code before tests, then the files with the most past fixes first. No model, about a quarter of a second on KServe.

## Does it help?

We replayed 4,170 past changes from 13 projects. Each had at least one file that needed a fix in the next 45 days, and at least one that didn't. The order only sees what happened before the change.

| | By name | Ours | By chance |
| --- | --- | --- | --- |
| A file that later needed a fix comes first | 47% | **63%** | 35% |
| Files read before reaching one | 2.6 | **2.0** | |

Each project counts equally. It was better than the order by name in all 13, by between 4 points (Kivy) and 33 (FastAPI).

## What it doesn't show

- **That the change caused the later fix.** "A fix touched this file within 45 days" is a stand-in, and files that change often collect fixes for other reasons too.
- **That reviewers find more bugs.** That needs people, and we haven't run it.
- **Anything about a new file.** It has no history, so it goes after the files that have some.
- **That tests should come second.** Mixing them in by fixes alone scored 65%. We put code first because a bug there reaches users.

Commits count as fixes when their message says so (`fix`, `bug`, `regression`, `crash`). Changelogs, docs, lock files and generated files are left out of the order and of the test. The live tool also reads `.gitattributes` and "do not edit" headers, which this replay can't.

Run it again: the command for each log is at the top of [`measure.mjs`](measure.mjs).
