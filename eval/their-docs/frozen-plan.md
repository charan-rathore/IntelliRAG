# Decided before the frozen questions were run

Chosen on the 48 development questions only (right / wrong / right no):

| | Right line | Wrong line | Right no (of 14) |
| --- | ---: | ---: | ---: |
| Today's picker, 2 pages | 13 | 9 | 12 |
| **Same picker, but a line the cross-encoder scores 2 or less is skipped** | **16** | **4** | **13** |

- The model is ms-marco-MiniLM-L-6-v2, made smaller with int8. It scores the lines the word picker would accept, about 8 a question. It writes nothing.
- 1, 2 and 3 as the cut-off give the same four wrong quotes. 2 is the middle.
- It ships only if, on the frozen 30, it gets clearly more right or clearly fewer wrong, and nothing gets worse: no more wrong quotes and no fewer right lines.
- Also logged in the same run, but not used to decide: any line it scores over 7, even with few shared words.
- A result is marked by the pattern written with each question. Then each quote is read.
