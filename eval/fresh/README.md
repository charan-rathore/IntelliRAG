# New repositories, every day

A fixed test set gets learned: you fix what it asks and the score goes up. So every day at 18:11 India time the date draws 24 repositories, one for each of eight languages and three sizes, and asks each one ten usual questions.

Nobody labels them.

- **GitHub marks two answers.** It knows each repo's licence and main language.
- **Rules mark the rest.** A quote is on the line it names. The same question reworded gets the same answer. An answer whose passage is cut out isn't repeated.

Every miss is named in the day's line, with both counts when GitHub disagrees about the language. Quotes of eight letters or fewer, such as `npm test`, are never cut out, so "Doesn't repeat an answer that was cut out" reads lower than it should. The line says which ones those are.

A broken rule fails the run. Accuracy is only recorded, because 24 repos a day is too few to judge by. Results collect on the [`eval-history`](https://github.com/charan-rathore/IntelliRAG/blob/eval-history/fresh.jsonl) branch, a line a day.

**What to do with a miss.** Read it, fix the cause and not the repo, then add the case to a fixed set so it stays fixed.

```bash
cd web && GITHUB_TOKEN=$(gh auth token) npx tsx scripts/fresh-eval.ts --date 2026-12-29
```
