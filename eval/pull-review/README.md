# Checking a pull request against the rest of its repo

A diff shows what changed. It can't show the call somewhere else that still expects the old function, or the helper that was already there. [/review](https://intellirag-live-own-track.vercel.app/review), `check_pull_request` and `check_changes` look for those two things by name. No model is involved, so a check costs nothing and says the same thing twice.

## How often it's wrong

Ten projects: pytest, parse-server, KServe, Kivy, findutils, Stingray, icalendar, and three of our own.

| | |
| --- | --- |
| Merged changes with a false "left behind" | **0 of 1,091** |
| Calls left behind that it noticed, after taking away one function at a time | **1,771 of 1,868** (95%) |
| Merged changes where it said "the repo already has one" | 6 of 1,091 |
| Of those 6, ones that do the same job | 6 |

Merged changes were reviewed and passed their tests, so a call left behind in one is almost always our mistake. The history of findutils and icalendar was too short here, so they count only in the second row.

The last row flatters us. An earlier version also flagged functions that share a name and nothing else, like `nameOf(path)` and `nameOf(code)`. We added the rule that they must take the same things after reading 11 of its answers from these same projects. It hasn't been tried on many new ones since.

```bash
cd web && npx tsx ../eval/pull-review/measure.ts ~/src/pytest 200
```

## What it misses

- **A name with more than one home.** When two files define `set_trace`, nothing here can say which one a call means, so it stays quiet. That's most of the 97 it missed.
- **Functions reached without their name**: passed as a string, registered by a decorator, re-exported as something else.
- **Short, common names.** `close` and `update` belong to everybody. Only names shaped like code count, such as `read_config` and `readConfig`.
- **The same helper under another name.** `slugify` and `make_slug` don't match.
- **Other languages.** Python, JavaScript, TypeScript, Go and Rust only.

## Where the other two answers come from

- Earlier attempts at the same issue: [eval/slop](../slop/README.md). 54% of the pull requests maintainers labelled slop were on an issue somebody had already tried, against 14% of merged ones.
- Which file to read first: [eval/review-order](../review-order/README.md).
