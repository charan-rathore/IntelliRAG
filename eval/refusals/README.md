# Refusing questions that borrow the source's words

A README for a queue never mentions retries. "How many times does p-queue retry a failed task?" still shares *p-queue*, *failed* and *task* with it, so passages clear a word-matching gate and the reader gets a confident answer about something else.

48 questions over two READMEs. 24 ask for something the source doesn't cover and must be refused. 24 are answerable, and many of those word the action differently from the docs ("halt" for "pause"), because over-refusing is how a stricter gate fails.

| | Before | After |
|---|---:|---:|
| Refused what it should, p-queue (development) | 1 / 12 | 7 / 12 |
| Refused what it should, **node-redis (holdout)** | 2 / 12 | **7 / 12** |
| Kept what it should, p-queue | 11 / 12 | 11 / 12 |
| Kept what it should, **node-redis (holdout)** | 10 / 12 | **9 / 12** |

**What changed.** The gate now reads what the question asks the thing to *do*. If the source has no word for that action, nor an everyday synonym, it refuses and names the missing word ([`asked-action.ts`](../../web/src/lib/rag/asked-action.ts)). A strong embedding match overrides it.

**What it cost.** One more answerable holdout question is refused: "Can I store replies locally?", where the README says *cache*. That one is left alone, because fixing it would mean tuning on the holdout. The refusal names the word it couldn't find, so a reader can reword.

**What still gets through.** 10 of 24. Either the action is in the source for another reason (`console.log` for "log to a file") or what's missing is a noun ("maximum memory per task"). Word matching won't fix those.

**A mistake worth recording.** The first version read "Does time *spent* waiting count?" as asking whether something can "spent", and cost the [conversation eval](../conversations/README.md) three follow-up answers (86.4% to 72.7%). That eval's CI check passed anyway, because both of its arms got worse together. It now has a fixed floor too.

The questions and the rule have the same author, so this shows that a known leak got smaller, not how the gate does on questions strangers ask. The questions were committed before the rule.

```sh
cd web && npx tsx scripts/refusal-eval.ts          # both sources
cd web && npx tsx scripts/refusal-eval.ts --check  # what CI runs
```
