# The same question, asked the way people ask it

Nobody types "How do I install it?" They type "hey, can someone tell me how do I install it? thanks!", or paste it in bold, or in capitals. The answer shouldn't move.

This exam has no answer key, so there's no key to get wrong. It asks each of twelve everyday questions plainly, then sixteen other ways, and expects the same file and the same line. Then it checks that every quote is really on the line it claims.

| Eleven real projects, 1,980 rewordings | Before | After |
| --- | --- | --- |
| Same answer as the plain question | 1,740 (88%) | **1,980 (100%)** |
| Quotes on the line they claim | 177 of 187 | **165 of 165** |

The projects are uv, channels, FastAPI, Kivy, Ollama, pandas, requests, pytest, p-queue, Svelte and Vite. It says nothing about whether the plain answer was right. [`real-questions`](../real-questions/README.md) does that, and its score didn't change.

Nineteen fewer quotes than the first run is the point: reading them all showed five projects answering "How do I set a timeout?" with something else that can be *set*. They now say no. The other changes are "run the tests" and "contribute", which used to quote a sentence and now give the command or the first step.

## What it found

1. **Manners were searched for.** "someone", "tell" and "thanks" outranked the words that mattered. They're now set aside before searching ([`plain-question.ts`](../../web/src/lib/rag/plain-question.ts)), and only when they surround the question: "How do I say thanks?" keeps its last word.
2. **Options tables couldn't answer.** The right table was found, then thrown away because rows were never quoted. "What does `--port` do?" got a no.
3. **A repeated sentence opened at its first copy.** Docs say "Example response:" many times. The one in the section that answered is now the one shown.
4. **`.. code-block:: sh` was given as an answer** in Python projects' docs.
5. **"MIT" had no line to open**, being too short to look for.
6. **"python" got an answer where "Python" got a no**, in projects with no Python in them.
7. **Windows matched "rolling window"**, so pandas answered "does it work on Windows?" with a list of DataFrame methods.
8. **A pasted `git clone` line or a link in a sentence wasn't recognised as a repo**, while `github.com/topics/rust` was.

## What we tried and dropped

"Caching", "cached" and "cache" are three different words to the search, and "logging" isn't "logs". Giving them one form looks obviously right. It cost follow-up questions 5 points (76.9% to 71.8%) and lost two passages on real issues, so it isn't in.

## Run it

```sh
cd web
npx tsx scripts/reworded-eval.ts --check                      # the two READMEs in this repo, on every push
npx tsx scripts/reworded-eval.ts --repos <folder of owner_repo checkouts>
```
