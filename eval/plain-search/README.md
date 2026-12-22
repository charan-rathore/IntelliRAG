# IntelliRAG against plain search

82 real GitHub issue titles, word for word, from two libraries nobody tuned for: chokidar and commander.js. The README settles 34 of them. For the other 48 the right answer is no.

Plain search is SQLite's full-text search over the same passages. It shows its top three.

| | IntelliRAG | Plain search |
|---|---:|---:|
| Showed the right passage | 12 / 34 | **22 / 34** |
| Said no when the README doesn't cover it | **28 / 48** | 1 / 48 |
| Showed something that doesn't answer the question | **33 / 82** | 59 / 82 |

**IntelliRAG knows when to stop. Plain search doesn't.** That is the difference that matters when the reader can't check the answer.

**It also gives up too easily.** It refused or dropped 22 passages it should have shown. Seven times, counting the older questions too, the right passage was already first or second and it refused because a word in the question isn't in the docs: *UDS*, *esm*, *MSYS2*. Issue [#288](https://github.com/charan-rathore/IntelliRAG/issues/288) has the plan.

**How far to trust it.** One person's labels, written before the first run. 38 titles were left out because the title alone doesn't say what is being asked. Keyword mode only: no embeddings and no model writing the answer. Plain search always shows three passages and IntelliRAG shows one to three, which helps plain search find more and mislead more.

```sh
cd web && npx tsx scripts/plain-search-eval.ts       # -v lists every question; needs Node 22
```
