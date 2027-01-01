# Refusing questions that borrow the source's words

A README for a queue never mentions retries. "How many times does p-queue retry a failed task?" still shares *p-queue*, *failed* and *task* with it, so passages clear a word-matching gate and the reader gets a confident answer about something else.

48 questions over two READMEs. 24 ask for something the source doesn't cover and must be refused. 24 are answerable, and many of those word the action differently from the docs ("halt" for "pause"), because over-refusing is how a stricter gate fails.

| | Before | After |
|---|---:|---:|
| Refused what it should, p-queue (development) | 1 / 12 | 8 / 12 |
| Refused what it should, **node-redis (holdout)** | 2 / 12 | **7 / 12** |
| Kept what it should, p-queue | 11 / 12 | 11 / 12 |
| Kept what it should, **node-redis (holdout)** | 10 / 12 | **9 / 12** |

**What changed.** The gate now reads what the question asks the thing to *do*. If the source has no word for that action, nor an everyday synonym, it refuses and names the missing word ([`asked-action.ts`](../../web/src/lib/rag/asked-action.ts)). A strong embedding match overrides it.

**What it cost.** One more answerable holdout question is refused: "Can I store replies locally?", where the README says *cache*. That one is left alone, because fixing it would mean tuning on the holdout. The refusal names the word it couldn't find, so a reader can reword.

**What still gets through.** 9 of 24. Either the action is in the source for another reason (`console.log` for "log to a file") or what's missing is a noun ("maximum memory per task"). Word matching won't fix those.

**Tried on 1 January 2027, and not used: does the quote do what was asked?** Ask how to close a connection, cut that answer out, and we offer the line about opening one. So we checked the quoted line itself for the action, or a word for the same action. [Swapping in an opposite](https://arxiv.org/abs/2310.19403) is a known way to write questions a text can't answer. The bet was 12 to 14 of 26 correct noes on [strangers' questions](../real-questions/README.md), losing no right line.

| On the 63 strangers' questions | New correct noes | Right lines lost |
| --- | ---: | ---: |
| The quote says the opposite | 0 | 0 |
| The quote and its heading never name the action | 2 | **5 of 21** |
| The whole section never names it | 1 | **4 of 21** |

On the questions of this page the second rule refuses 6 more that it should, and 11 more that it shouldn't. Titles name an action the answer words differently: "handle exceptions" is answered by a line about `.add()`. The opposites rule lost no right line on real questions, but all it did across the other 82 was remove one wrong quote.

**A mistake worth recording.** The first version read "Does time *spent* waiting count?" as asking whether something can "spent", and cost the [conversation eval](../conversations/README.md) three follow-up answers (86.4% to 72.7%). That eval's CI check passed anyway, because both of its arms got worse together. It now has a fixed floor too.

The questions and the rule have the same author, so this shows that a known leak got smaller, not how the gate does on questions strangers ask. The questions were committed before the rule.

```sh
cd web && npx tsx scripts/refusal-eval.ts          # both sources
cd web && npx tsx scripts/refusal-eval.ts --check  # what CI runs
```
