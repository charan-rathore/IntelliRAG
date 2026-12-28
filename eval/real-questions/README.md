# Questions strangers asked

Every other question set here was written by the project, which means the author of the search also wrote its exam. This one is 63 titles from the p-queue and node-redis issue trackers, word for word: typos, half sentences, "Support deno".

Each is labelled against the pinned README. 37 are covered, with a phrase from the passage that settles it. 26 are not, and the right answer is no.

## What the README reader shows

The landing page calls `askDocument` with the full repository name and quotes one section. It scores **33 of 63** on these titles. The table below measures the separate retrieval pipeline, which can draw on several passages and scores **35 of 63**. Neither number measures visits or user satisfaction.

| Pinned README | Matching quote | Correct refusal |
| --- | ---: | ---: |
| p-queue | 13 / 20 | 3 / 11 |
| node-redis | 8 / 17 | 9 / 15 |

For example, [p-queue #183](https://github.com/sindresorhus/p-queue/issues/183) gets a quote about overriding a timeout, missing its definition. Run `npx tsx scripts/real-questions-eval.ts --split dev` from `web` to see each miss. The same phrase matcher and labels score both paths. A match is a proxy for a useful answer.

CI checks each previously correct reader response by issue URL, so gaining a quote elsewhere cannot hide a loss. To update the baseline after reviewing the changed cases, run the script with `--write` alone, then `npx tsx scripts/landing-hero.ts` and review the generated diff.

## Retrieval pipeline

| | Before | After |
|---|---:|---:|
| Right passage reached the answer, p-queue (development) | 16 / 20 | 16 / 20 |
| The line that settles it was quoted, p-queue | 13 / 20 | 13 / 20 |
| Said no when it should, p-queue | 0 / 11 | 3 / 11 |
| Right passage reached the answer, **node-redis (holdout)** | 10 / 17 | 11 / 17 |
| The line that settles it was quoted, **node-redis** | 9 / 17 | 10 / 17 |
| Said no when it should, **node-redis** | 5 / 15 | **9 / 15** |

**This is worse than our other evals say, and closer to the truth.** On questions we wrote, 20 of 24 answerable ones were kept. On questions other people wrote, the right line is quoted for 22 of 37.

**What changed.** The gate now notices a name the source has never heard of: *deno*, *twemproxy*, *AsyncLocalStorage*. A word counts as a name when it isn't in the source, isn't everyday English (a 33 KB filter built from a public word list) and isn't a typo of a word the source uses. See [`foreign-name.ts`](../../web/src/lib/rag/foreign-name.ts).

**What we tried and left off.** Cutting the README at its headings, so one method is one passage, quoted the right line for 15 of 20 p-queue questions instead of 13. It also took the [follow-up eval](../conversations/README.md) from 86% to 73%, because those questions need neighbouring passages together. It's an option (`sections`), not the default.

**What still goes wrong.**
- Meaning, not words: "how to set expire time" never reaches `EX: 10`. No keyword search will get there. Embeddings might, and that arm hasn't been run yet.
- Missing things with ordinary names: "One Queue, Multiple workers", "how to set redis get command timeout".

**How far to trust it.** Two libraries, 63 questions, one person's labels. The first run exposed labelling mistakes on p-queue (its FAQ had been missed), fixed before anything in the search changed. The node-redis labels are as first committed. After the holdout run, one general rule was added: adverbs aren't names, because the older refusal set lost "How do I run several commands atomically?". It changed no result here. A later fix for title capitals and contractions, found on eval/plain-search, moved node-redis from 10 to 11 passages and 9 to 10 quotes.

```sh
cd web && npx tsx scripts/real-questions-eval.ts          # both
cd web && npx tsx scripts/real-questions-eval.ts --check  # what CI runs
```
