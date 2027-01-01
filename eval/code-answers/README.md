# Does `ask` quote the code, or only a test of it?

35 questions about how six repositories work, each with the files that hold the answer. The answers were written down from reading the code. Score: is the first quoted file one of them, and is any?

```
git clone --depth 1 https://github.com/<each repo in cases.json>   # into one folder
node eval/code-answers/run.mjs <that folder>
```

31 December 2026, before and after leaving tests for last:

| Questions | Right file first | Right file quoted at all |
| --- | --- | --- |
| 20 used while building (p-queue, kubernetes-client/python, HAMi) | 12 → 17 | 18 → 19 |
| 15 written afterwards, on repos not looked at (click, httpx, cobra) | 4 → 6 | 9 → 11 |

A test repeats a question's words more often than the code it tests, so it won on words. Tests are now read only when the question asks about one, or when nothing else answers.

**What an answer costs to read.** About 5,100 characters, against about 53,000 for the files it quotes, opened whole. That second number is a ceiling: an agent that searches first and opens part of a file reads less.

**Still wrong.** A guide in the docs often comes before the code (cobra's user guide, click's documentation). Some of those pages do answer the question, so this score is strict. "How does it suggest a similar option when I mistype one?" finds nothing useful: the code says "possibilities", not "suggest".
