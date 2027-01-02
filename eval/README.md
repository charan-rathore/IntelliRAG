# What we measure

`cd web && npm run evals` runs everything here that needs no key and no download, in under a minute. [The latest scores](SCOREBOARD.md), and [what stops them from going up](BLOCKERS.md).

| Folder | What it asks |
|---|---|
| [`wild-repos`](wild-repos/README.md) | Does it get the basics right on 35 repos nobody chose? |
| [`real-questions`](real-questions/README.md) | Can it answer what strangers asked on GitHub, or say no? |
| [`plain-search`](plain-search/README.md) | How does it compare with plain full-text search on two other libraries? |
| [`which-test`](which-test/README.md) | Which test goes with the file you're about to change? |
| [`like-this`](like-this/README.md) | Do past changes that sound like an issue point at the file to fix? |
| [`elsewhere`](elsewhere/README.md) | Can a report say that its bug is in another project? |
| [`github-issues`](github-issues/README.md) | Does it find the file a real bug report is about? |
| [`reworded`](reworded/README.md) | Does "hey, can someone tell me...? thanks!" get the same answer as the plain question? |
| [`fresh`](fresh/README.md) | Does it hold on 24 repos nobody has seen, new ones every day? |
| [`stress`](stress/README.md) | Change one thing: is the answer still honest? |
| [`refusals`](refusals/README.md) | Does it refuse a question written with the source's own words? |
| [`conversations`](conversations/README.md) | Does a follow-up question keep its meaning? |
| [`repo-support`](repo-support/README.md) | Does the evidence an answer needs reach the answer? |
| [`code-search`](code-search/README.md) | Can it find a function from a plain question? |
| [`first-issues`](first-issues/README.md) | How many "good first issues" that look free already have a fix open? |

## Measured question by question

Every comparison runs a baseline and IntelliRAG on **the same questions**. The gain carries a 95% interval (paired bootstrap over questions, 2,000 resamples, following [Miller, *Adding Error Bars to Evals*](https://arxiv.org/abs/2411.00640)), and each square is one question: yellow got better, red got worse, grey didn't move. No model runs in any of these; they measure whether the right evidence reached the answer.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../docs/images/readme/evals-dark.jpg">
  <img alt="Four eval rows. Each shows the baseline and IntelliRAG on a 0 to 100 axis, the gain with its 95% interval, and one small square per question coloured by whether it got better, worse or stayed the same." src="../docs/images/readme/evals-light.jpg">
</picture>

| What was measured | n | Baseline → IntelliRAG | Gain, 95% interval | Better / worse / same | Kept honest by |
| --- | ---: | --- | --- | --- | --- |
| [Questions strangers asked on GitHub](real-questions/README.md), p-queue and node-redis issue titles word for word | 63 | 27 → **35 right** | +12.7 pts [+4.8, +22.2] | 8 / 0 / 55 | **Checked on every push**. Right means it quoted the line that settles the issue, or said no when the README doesn't cover it. Our hardest set, and the lowest score |
| [Right file ranked first](github-issues/README.md), real GitHub issues (SWE-bench Lite) | 170 | 35.3% → **45.3%** | +10.0 pts [+4.7, +15.3] | 21 / 4 / 145 | Lift tuned on sympy only; these four repos never used for tuning |
| Right file in the top 5 | 170 | 60.6% → **65.9%** | +5.3 pts [+1.8, +9.4] | 11 / 2 / 157 | same |
| [Required evidence that reached the answer](repo-support/README.md), 3 unrelated docs competing | 15 | 63.3% → **83.3%** | +20.0 pts [0, +40.0] | 3 / 0 / 12 | Project-written questions, seen in development: exploratory |
| Same, README alone | 15 | 73.3% → 73.3% | no change | 0 / 0 / 15 | Reported because it's a tie |
| [Follow-up questions with complete evidence](conversations/README.md) | 22 | 63.6% → **86.4%** | +22.7 pts [0, +45.5] | 6 / 1 / 15 | **Checked on every push**: session intent may never lose to the turn-only baseline |
| [Code search, nDCG@10](code-search/README.md), CoSQA dev | 313 | 42.86 → **46.42** | +3.6 [+0.3, +6.8] | 92 / 56 / 165 | **Checked on every push**: the lead over BM25 must stay ≥ 2.00 |
| [Trick questions refused](refusals/README.md), written with the source's own words | 24 | 0 → **15 of 24** | Wilson interval 43%–79% | 15 / 0 / 9 | **Checked on every push**. Half the set is a holdout README. The gate also wrongly refuses 4 of 24 answerable ones |
| Off-topic questions refused | 5 | 0 → **5 of 5** | Wilson interval 57%–100% | 5 / 0 / 0 | Includes a prompt injection; plain BM25 can't refuse |

Read the intervals as well as the gains. The two small sets (15 and 22 questions) can't rule out zero gain yet. Code search improves on average while 56 of its 313 queries get worse. These numbers come straight from the committed runs in [`eval/`](.): `web/scripts/landing-evals.ts` computes them, and `landing-evals.test.ts` fails if the landing page and the runs ever disagree.

**What runs on every push** ([Web RAG quality](../.github/workflows/web-quality.yml)): type check and production build, about 600 retrieval and storage tests, the conversation, learning, refusal and real-question evals with `--check` (clean and with distractors), and CoSQA with `--check`. The [MCP workflow](../.github/workflows/mcp.yml) runs the packaged server over stdio. Retrieval takes about 0.1 ms for keywords, 4 ms to rerank and 0.4 ms to pack on a laptop CPU, before network, database or model.

**What didn't work is published too**, so nobody repeats it: the opt-in coverage packer (+1 question on the clean README, −10 points with distractors), case memory on real issues (−6.5 points first-file, −1.8 after sleep), BM25 parameter grids on CoSQA, chunk sizes 384/256/192, and on BEIR two fusion schemes that fix FiQA but cost NFCorpus. The eval READMEs and [#235](https://github.com/charan-rathore/IntelliRAG/pull/235) have the numbers.

## What it refuses, and where the refusal falls short

A passage can be cited only if it clears a minimum calibrated score (0.24), shares enough of the question's distinctive words, and scores at least 62% as well as the best passage. Questions that ask for a specific field the passages don't contain, like a password, are refused even when a passage is on topic: in the refusal above, the closest passage scores 0.451, well above the cut, and is still struck out.

Questions that borrow the source's own words are harder. p-queue has no retry feature, but "p-queue", "failed" and "task" match plenty of passages. The gate also checks what the question asks the thing to *do*, and when the source has no word for it, says which one is missing:

<img src="../docs/images/readme/refusal-phone.jpg" width="360" alt="The lab on a phone refusing &quot;How many times does p-queue retry a failed task by default?&quot; It says the source never mentions retry, and suggests asking with a different word.">

This catches 15 of the 24 such questions we wrote. "Does p-queue log completed tasks to a file?" still gets through, because the README does say `console.log`. [`eval/refusals`](refusals/README.md) lists every miss.

## What it doesn't do yet

- **Refuse every question that reuses the source's words.** 10 of our 24 still get passages back, mostly when what's missing is a noun ("maximum memory per task").
- **Quote the defining line when there's no model.** Asked "Does onIdle wait for tasks that are already running?", the demo quotes `.onPendingZero()` and `.onSizeLessThan()` lines but not `.onIdle()`'s own definition, which sits in a passage it cited.
- **Label quotes cleanly.** Some quoted lines still show raw `**` from the README's headings, and a passage's title can name the section where the chunk starts rather than the quoted one.
- **Answer in prose on the public demo.** There is no model key or semantic search there, and you can't add sources. Both work locally.
- **Prove it beyond a few datasets.** The repo-support eval is one README with 20 project-written questions that were looked at during development, so treat it as exploratory. The GitHub-issues, CoSQA and BEIR sets are external.
- **Keep the Python reference's nightly gate green.** `rag-platform/` passes on pull requests, but its nightly quality gate failed on 17 December on tail (P10) floors.

## What a question costs

Measured on the docs of pandas, pytest, uv, Vite, Svelte and Ollama together: 7,309 passages, 12.3M characters, two CPU cores. Each question loads its own rows, as a request does.

| | Before | After |
| --- | ---: | ---: |
| First question | 1,772 ms | 479 ms |
| Every later question, median | 1,747 ms | 14 ms |
| Building the index | 681 ms | 375 ms |
| Memory the index holds | 71.5 MB | 12.8 MB |

Before, each question split every passage into words again, four times over. Now that happens once, is kept by content (so a new request with the same passages reuses it), and is dropped oldest first past 32M characters. Postings are flat number arrays instead of a map per passage. 220 answers over 11 repos came out identical before and after.

The same index in Rust built in 149 ms. That would save about 0.2 s, once per corpus, and nothing on the questions after it, so it isn't worth a second toolchain and a copy of the text across the boundary.

`cd web && node --expose-gc --import tsx scripts/index-bench.ts <folder of docs>...`
