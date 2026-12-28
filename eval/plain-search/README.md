# IntelliRAG against plain search

82 real GitHub issue titles, word for word, from two libraries we hadn't looked at before: chokidar and commander.js. The README settles 34 of them. For the other 48 the right answer is no.

Plain search is SQLite's full-text search over the same passages. It shows its top three.

| | IntelliRAG | Plain search |
|---|---:|---:|
| Showed the right passage | 15 / 34 | **22 / 34** |
| Said no when the README doesn't cover it | **25 / 48** | 1 / 48 |
| Showed something that doesn't answer the question | **36 / 82** | 59 / 82 |

**IntelliRAG knows when to stop. Plain search doesn't.** That is the difference that matters when the reader can't check the answer.

**It also gives up too easily.** It refused or dropped 19 passages it should have shown. Often, counting the older questions too, the right passage was already first or second and it refused because a word in the question isn't in the docs: *UDS*, *esm*, *MSYS2*. Issue [#288](https://github.com/charan-rathore/IntelliRAG/issues/288) has the plan.

**One fix came from reading these results, so this set is no longer untouched.** The first run scored 12, 28 and 33. It was refusing because the docs never mention *doesn* (from "doesn't"), *Request* (from "Feature Request:") or *Folders* (from a title in capitals). Fixing that found three more right passages and lost three refusals that had been right only by accident. Showing the closest passage under a refusal was also tried and dropped: 3 of the 22 shown were the answer.

**Search by meaning is a trade, not the fix.** With the product's own embedder (bge-small) the right passage is shown 18 times instead of 15, and two correct refusals are lost. On the 63 titles we tune on it is 27 to 29, and three lost. A cross-encoder ranks worse than what we have. The right passage is already in our top three 22 times, so what's missing is a better judgement of which of those three to show. `web/scripts/titles-bench.ts` runs this in CI.

**How far to trust it.** One person's labels, written before the first run. 38 titles were left out because the title alone doesn't say what is being asked. Keyword mode only: no embeddings and no model writing the answer. Plain search always shows three passages and IntelliRAG shows one to three, which helps plain search find more and mislead more.

```sh
cd web && npx tsx scripts/plain-search-eval.ts       # -v lists every question; needs Node 22
```
