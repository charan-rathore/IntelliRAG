# What stops the scores from going up

Checked on 29 December 2026. Each one has the number it costs and what would unblock it.

## In our code

| | What goes wrong | What it costs | What would fix it |
| --- | --- | --- | --- |
| 1 | **It answers when it should say no.** The check asks whether a passage shares the question's words, not whether it answers it. | 14 of 26 GitHub questions the docs do not cover, 9 of 24 trick questions, 6 of 18 when the right passage is cut out ([`stress`](stress/README.md)) | A judge that reads the question and the passage together. On project websites a small local one [removed both wrong quotes and one of three right ones](their-docs/README.md), so it isn't used. The word rules we tried are in [the main table](README.md) |
| 2 | **It drops the right passage after finding it.** [#288](https://github.com/charan-rathore/IntelliRAG/issues/288) | 33 right passages, 11 of them at the support check | The same judge. Lowering the cut-off alone won back 0 or 1 of 37 |
| 3 | **Plain words don't meet the API's words.** [#188](https://github.com/charan-rathore/IntelliRAG/issues/188): "stop new tasks from starting" never finds `.pause()` | Part of the 16 of 37 real questions quoted wrong or not at all | Search by meaning on /ask. It runs in the reader's browser today, by words only |
| 4 | **A provider can name one model and serve another.** We store the name it sends back. Nothing tests whether it's true. [#273](https://github.com/charan-rathore/IntelliRAG/issues/273) | A quiet swap would look like our answers getting worse | A small daily test only the real model can pass |
| 5 | **Meanings are stored as text in the database.** [#271](https://github.com/charan-rathore/IntelliRAG/issues/271) | Every search reads all of them into the app, so big libraries get slow | A vector column and an index, with a migration |

## Outside our code

| | What's missing | What it holds back | Who can fix it |
| --- | --- | --- | --- |
| 6 | No GitHub token on the live site | 60 lookups an hour for each visitor's network. Ask a repo now falls back to jsDelivr's list for repos under 50 MB (26 of our 35). Issues and pull requests have no such way round | The owner adds `GITHUB_TOKEN` in Vercel |
| 7 | No web search key on the live site | A question the docs don't cover ends at "no" | The owner adds `TAVILY_API_KEY` in Vercel |
| 8 | No budget for a model in CI | Nothing on this page grades a written answer, only the evidence for it | A capped key, used nightly |
| 9 | The test sets are small, and we wrote some of the questions | 37 and 24 questions can't show a small gain | More issue titles, labelled by someone who hasn't seen the code |
