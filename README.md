<p align="center">
  <img src="docs/images/brand/intellirag-mark-animated.svg" width="80" alt="IntelliRAG mark: a citation bracket around a passage, one line highlighted">
</p>

<h1 align="center">Intelli<b>RAG</b></h1>

<p align="center">
  <b>For developers reading a library's docs or a teammate's repo.</b><br>
  Ask a question and every sentence of the answer points at the line that proves it.<br>
  When the source doesn't say, you get a plain no instead of a confident guess.
</p>

<p align="center">
  <a href="https://intellirag-live-own-track.vercel.app/">Live demo</a> ·
  <a href="#measured-question-by-question">Evals</a> ·
  <a href="#how-it-fits-together">How it fits</a> ·
  <a href="#run-it">Run it</a> ·
  <a href="#use-it-from-your-coding-agent">Claude Code, Codex, Hermes</a> ·
  <a href="#what-it-doesnt-do-yet">Limits</a>
</p>

<p align="center">
  <a href="https://github.com/charan-rathore/IntelliRAG/actions/workflows/web-quality.yml"><img alt="Web RAG quality" src="https://github.com/charan-rathore/IntelliRAG/actions/workflows/web-quality.yml/badge.svg"></a>
  <a href="https://github.com/charan-rathore/IntelliRAG/actions/workflows/mcp.yml"><img alt="MCP server" src="https://github.com/charan-rathore/IntelliRAG/actions/workflows/mcp.yml/badge.svg"></a>
  <img alt="MIT license" src="https://img.shields.io/badge/license-MIT-black">
</p>

<picture>
  <source media="(prefers-color-scheme: dark) and (prefers-reduced-motion: no-preference)" srcset="docs/images/readme/landing-dark.webp">
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/readme/landing-dark.jpg">
  <img alt="The IntelliRAG landing page. A box asks the p-queue README a real GitHub issue title: clear() should reject pending tasks? A commit graph flows into the box, one lane lights up, and line 353 of the README is highlighted as the answer. Asked to support deno, it says the README never mentions deno." src="docs/images/readme/landing-light.jpg">
</picture>

## Who it's for, and the problem

**You need an answer you can trust from docs you didn't write.** A chat model gives you one either way, and wrong answers usually arrive *with* sources attached. In a 2026 audit of two commercial RAG products, 98% and 100% of their wrong answers came with citations ([arXiv:2608.26385](https://arxiv.org/abs/2608.26385)). The retriever finds something on the topic and the model fills the gap.

**IntelliRAG decides whether the evidence exists before any model runs.** Every passage gets a calibrated score, and only passages that clear an evidence gate may be cited. If none clear it, you get a refusal and no citations. You can check it on the landing page: ask p-queue or node-redis anything, or drop in a file of your own. The product's own search and gate answer in your browser, with no model and no key.

**Your coding agent can use the same check.** Claude Code, Codex or Hermes can call IntelliRAG over MCP before quoting docs in a PR or a reply, and get passages or a refusal back.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/readme/cards-dark.jpg">
  <img alt="Five cards: every answer shows its line; or a straight no; follow up like a person; still works when the AI doesn't; tell it what was right." src="docs/images/readme/cards-light.jpg">
</picture>

## Also: from a bug report to your pull request

Give Issue Scout a repo. It finds open issues you could fix, pulls the error, versions and steps out of the report, points at the file to open first, and suggests where the failing test goes. Every claim is marked on the reporter's own words, and what the report leaves out is listed as missing. Below is a real 2021 pytest issue; the file it picks first is the one the merged fix changed.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/readme/issue-dark.jpg">
  <img alt="A real pytest bug report on the left with the error, operating system and version highlighted. On the right, five steps from reading the report to how it was really fixed, with a thread from the highlighted error to the line that uses it." src="docs/images/readme/issue-light.jpg">
</picture>

## Measured question by question

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/readme/results-dark.jpg">
  <img alt="45% right file first on 170 real bug reports, against 35% for text match. 86% of follow-up questions with everything they need, against 64% without memory. 54% of 63 questions strangers asked on GitHub answered or refused correctly, against 43% before the new gate." src="docs/images/readme/results-light.jpg">
</picture>

Every comparison runs a baseline and IntelliRAG on **the same questions**. The gain carries a 95% interval (paired bootstrap over questions, 2,000 resamples, following [Miller, *Adding Error Bars to Evals*](https://arxiv.org/abs/2411.00640)), and each square is one question: yellow got better, red got worse, grey didn't move. No model runs in any of these; they measure whether the right evidence reached the answer.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/readme/evals-dark.jpg">
  <img alt="Four eval rows. Each shows the baseline and IntelliRAG on a 0 to 100 axis, the gain with its 95% interval, and one small square per question coloured by whether it got better, worse or stayed the same." src="docs/images/readme/evals-light.jpg">
</picture>

| What was measured | n | Baseline → IntelliRAG | Gain, 95% interval | Better / worse / same | Kept honest by |
| --- | ---: | --- | --- | --- | --- |
| [Questions strangers asked on GitHub](eval/real-questions/README.md), p-queue and node-redis issue titles word for word | 63 | 27 → **34 right** | +11.1 pts [+3.2, +19.0] | 7 / 0 / 56 | **Checked on every push**. Right means it quoted the line that settles the issue, or said no when the README doesn't cover it. Our hardest set, and the lowest score |
| [Right file ranked first](eval/github-issues/README.md), real GitHub issues (SWE-bench Lite) | 170 | 35.3% → **45.3%** | +10.0 pts [+4.7, +15.3] | 21 / 4 / 145 | Lift tuned on sympy only; these four repos never used for tuning |
| Right file in the top 5 | 170 | 60.6% → **65.9%** | +5.3 pts [+1.8, +9.4] | 11 / 2 / 157 | same |
| [Required evidence that reached the answer](eval/repo-support/README.md), 3 unrelated docs competing | 15 | 63.3% → **83.3%** | +20.0 pts [0, +40.0] | 3 / 0 / 12 | Project-written questions, seen in development: exploratory |
| Same, README alone | 15 | 73.3% → 73.3% | no change | 0 / 0 / 15 | Reported because it's a tie |
| [Follow-up questions with complete evidence](eval/conversations/README.md) | 22 | 63.6% → **86.4%** | +22.7 pts [0, +45.5] | 6 / 1 / 15 | **Checked on every push**: session intent may never lose to the turn-only baseline |
| [Code search, nDCG@10](eval/code-search/README.md), CoSQA dev | 313 | 42.86 → **46.42** | +3.6 [+0.3, +6.8] | 92 / 56 / 165 | **Checked on every push**: the lead over BM25 must stay ≥ 2.00 |
| [Trick questions refused](eval/refusals/README.md), written with the source's own words | 24 | 0 → **15 of 24** | Wilson interval 43%–79% | 15 / 0 / 9 | **Checked on every push**. Half the set is a holdout README. The gate also wrongly refuses 4 of 24 answerable ones |
| Off-topic questions refused | 5 | 0 → **5 of 5** | Wilson interval 57%–100% | 5 / 0 / 0 | Includes a prompt injection; plain BM25 can't refuse |

Read the intervals as well as the gains. The two small sets (15 and 22 questions) can't rule out zero gain yet. Code search improves on average while 56 of its 313 queries get worse. These numbers come straight from the committed runs in [`eval/`](eval/): `web/scripts/landing-evals.ts` computes them, and `landing-evals.test.ts` fails if the landing page and the runs ever disagree.

**What runs on every push** ([Web RAG quality](.github/workflows/web-quality.yml)): type check and production build, about 600 retrieval and storage tests, the conversation, learning, refusal and real-question evals with `--check` (clean and with distractors), and CoSQA with `--check`. The [MCP workflow](.github/workflows/mcp.yml) runs the packaged server over stdio. Retrieval takes about 0.1 ms for keywords, 4 ms to rerank and 0.4 ms to pack on a laptop CPU, before network, database or model.

**What didn't work is published too**, so nobody repeats it: the opt-in coverage packer (+1 question on the clean README, −10 points with distractors), case memory on real issues (−6.5 points first-file, −1.8 after sleep), BM25 parameter grids on CoSQA, chunk sizes 384/256/192, and on BEIR two fusion schemes that fix FiQA but cost NFCorpus. The eval READMEs and [#235](https://github.com/charan-rathore/IntelliRAG/pull/235) have the numbers.

## See it work

Ask the live lab a question the README answers, and one it doesn't:

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/readme/lab-dark.jpg">
  <img alt="The lab answering &quot;Does onIdle wait for tasks that are already running?&quot; with lines quoted from the p-queue README, each with a numbered citation." src="docs/images/readme/lab-light.jpg">
</picture>

The public demo has no model key, so the answer above is the cited passages themselves, labelled as quotes. With a key (locally or on your own host), a model writes the answer from the kept passages only and cites them sentence by sentence.

## How it fits together

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/diagram/how-it-fits-dark.png">
  <img alt="System diagram. Once per source: a repo, its docs and issues are cut by section and by function and indexed in Postgres. Every question arrives from you through the web API or from your agent through the MCP server, and goes through one engine: search, rank, gate. If enough evidence passes, any model writes the answer from those lines only. If nothing passes, it says no and no model is called. If the model fails, the lines are quoted instead. Ratings help the next search, and evals replay on every push." src="docs/diagram/how-it-fits.png">
</picture>

The gate comes before the model: a question with no evidence never reaches one. If the model fails after that, you still get the cited passages. The pipeline stage by stage is in [docs/DESIGN.md](docs/DESIGN.md); the diagram's source is [`docs/diagram/how-it-fits.html`](docs/diagram/how-it-fits.html).

| Where | What |
| --- | --- |
| [`web/`](web/) | The app: landing page at `/`, the lab at `/lab`, the retrieval runtime in `web/src/lib/rag` |
| [`mcp/`](mcp/) | The MCP server your agent calls, bundled from the same runtime |
| [`eval/`](eval/) | Datasets, frozen runs and a README per eval, including the negative results |
| [`skills/`](skills/) | Agent instructions for Claude Code, Codex and Hermes |
| [`rag-platform/`](rag-platform/) | A Python reference implementation, outside the served app ([docs](docs/PYTHON-PLATFORM.md)) |

## Run it

```sh
git clone https://github.com/charan-rathore/IntelliRAG.git && cd IntelliRAG/web
npm ci
npm run dev        # http://localhost:8080  (landing at /, lab at /lab)
npm test           # unit, retrieval and landing tests
```

You need Node 20 or newer. No key is needed: you get the pinned p-queue source and quoted answers, like the demo. Locally the database is a PGlite directory on disk, so you can also add your own GitHub repository or paste a document. For written answers, put `OPENROUTER_API_KEY` or `GEMINI_API_KEY` in `web/.env` ([`.env.example`](web/.env.example) lists every setting).

### Use it from your coding agent

```sh
claude mcp add intellirag -- npx -y github:charan-rathore/IntelliRAG
```

Seven tools: `index_folder`, `index_github`, `ask`, `search`, `feedback`, `new_topic`, `sources`. They run the same retrieval, gate and packing as the lab. The agent instructions are in [`skills/intellirag/SKILL.md`](skills/intellirag/SKILL.md).

## What it refuses, and where the refusal falls short

A passage can be cited only if it clears a minimum calibrated score (0.24), shares enough of the question's distinctive words, and scores at least 62% as well as the best passage. Questions that ask for a specific field the passages don't contain, like a password, are refused even when a passage is on topic: in the refusal above, the closest passage scores 0.451, well above the cut, and is still struck out.

Questions that borrow the source's own words are harder. p-queue has no retry feature, but "p-queue", "failed" and "task" match plenty of passages. The gate also checks what the question asks the thing to *do*, and when the source has no word for it, says which one is missing:

<img src="docs/images/readme/refusal-phone.jpg" width="360" alt="The lab on a phone refusing &quot;How many times does p-queue retry a failed task by default?&quot; It says the source never mentions retry, and suggests asking with a different word.">

This catches 15 of the 24 such questions we wrote. "Does p-queue log completed tasks to a file?" still gets through, because the README does say `console.log`. [`eval/refusals`](eval/refusals/README.md) lists every miss.

## What it doesn't do yet

- **Refuse every question that reuses the source's words.** 10 of our 24 still get passages back, mostly when what's missing is a noun ("maximum memory per task").
- **Quote the defining line when there's no model.** Asked "Does onIdle wait for tasks that are already running?", the demo quotes `.onPendingZero()` and `.onSizeLessThan()` lines but not `.onIdle()`'s own definition, which sits in a passage it cited.
- **Label quotes cleanly.** Some quoted lines still show raw `**` from the README's headings, and a passage's title can name the section where the chunk starts rather than the quoted one.
- **Answer in prose on the public demo.** There is no model key or semantic search there, and you can't add sources. Both work locally.
- **Prove it beyond a few datasets.** The repo-support eval is one README with 20 project-written questions that were looked at during development, so treat it as exploratory. The GitHub-issues, CoSQA and BEIR sets are external.
- **Keep the Python reference's nightly gate green.** `rag-platform/` passes on pull requests, but its nightly quality gate failed on 17 December on tail (P10) floors.

## More

Every screenshot here is taken from the running app by [`docs/images/readme/shoot.py`](docs/images/readme/shoot.py). Rerun it after changing the interface.

- [docs/DESIGN.md](docs/DESIGN.md): the pipeline stage by stage, the learning loops, and the research behind the design.
- [eval/](eval/): methods and every run, including the ones that lost.
- [docs/WEB.md](docs/WEB.md): deploying to Vercel with a database and a model key.
- [docs/PYTHON-PLATFORM.md](docs/PYTHON-PLATFORM.md): the Python reference implementation in `rag-platform/`, and its history.

MIT license.
