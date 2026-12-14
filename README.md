<p align="center">
  <img src="docs/images/brand/intellirag-mark-animated.svg" width="88" alt="IntelliRAG mark: a citation bracket around a passage, one line highlighted">
</p>

<h1 align="center">IntelliRAG</h1>

<p align="center">
  <b>Ask a question about a repo or a document. Every line of the answer points at the passage it came from,<br>
  and when the source doesn't say, IntelliRAG says so instead of guessing.</b>
</p>

<p align="center">
  <a href="https://intellirag-live-own-track.vercel.app/">Live demo</a> ·
  <a href="#use-it-from-your-coding-agent">Use it from Claude Code</a> ·
  <a href="#how-it-fits-together">How it fits together</a> ·
  <a href="#measured">Benchmarks</a> ·
  <a href="#what-it-doesnt-do-yet">Limits</a>
</p>

<p align="center">
  <a href="https://github.com/charan-rathore/IntelliRAG/actions/workflows/web-quality.yml"><img alt="Web RAG quality" src="https://github.com/charan-rathore/IntelliRAG/actions/workflows/web-quality.yml/badge.svg"></a>
  <a href="https://github.com/charan-rathore/IntelliRAG/actions/workflows/mcp.yml"><img alt="MCP server" src="https://github.com/charan-rathore/IntelliRAG/actions/workflows/mcp.yml/badge.svg"></a>
  <img alt="MIT license" src="https://img.shields.io/badge/license-MIT-black">
</p>

![The live IntelliRAG console on a desktop, answering "How do I cancel or remove a queued task?" with lines quoted from the p-queue README, each marked [1]; beside it the phone view refusing "What production database password does it specify?"](docs/images/readme/desktop-and-phone.jpg)

## Who it's for, and the problem

**You're reading a library's docs or a teammate's repo and need an answer you can trust.** A chat model will give you one either way. The trouble is that wrong answers usually arrive *with* sources attached: in a 2026 audit of two commercial RAG products, 98% and 100% of their wrong answers came with citations ([arXiv:2608.26385](https://arxiv.org/abs/2608.26385)). The retriever finds something on the topic, and the model fills the gap.

**IntelliRAG decides whether the evidence exists before any model runs.** Each passage is scored, and only passages that clear a support gate can be cited. If none clear it, you get a refusal and no citations. Under every answer, one line lists the words in your question that no cited passage contains, so you can see what's missing.

**Your coding agent can use the same check.** Claude Code, Codex or Hermes can call IntelliRAG over MCP before they quote docs in a PR or a reply, and get passages or a refusal back.

## How it fits together

![How IntelliRAG fits together. 1: you or your coding agent ask, through the console or the MCP server. 2: the query reaches the runtime. 3 to 6: retrieve (BM25 plus optional dense vectors), rerank, the evidence gate (refuse if nothing passes), pack 1,400 tokens, check coverage. 7: the answer, its citations and the missing words go back. A: a GitHub source is ingested at a pinned commit. B: an optional model (OpenRouter, Gemini or Ollama) writes the answer. C: Postgres, PGlite or memory stores it. D: a frozen eval replays the same functions.](docs/diagram/how-it-fits.png)

Follow the numbers. **1–2**: you ask in the console, or your agent asks through MCP. **3–6**: the evidence is decided before any model runs; the red dashed path is the refusal. **7**: the answer comes back with its citations and the words nothing covers. **A–D** are the outside pieces: the source, an optional model, storage, and the frozen eval. The diagram's source is [`docs/diagram/how-it-fits.html`](docs/diagram/how-it-fits.html).

## Run it

```sh
git clone https://github.com/charan-rathore/IntelliRAG.git && cd IntelliRAG/web
npm ci
npm run dev        # http://localhost:8080
```

You need Node 20 or newer. No key is needed: you get the pinned p-queue source and quoted answers, like the demo. Locally the database is a file on disk, so you can also add your own GitHub repository or paste a document. For written answers, put `OPENROUTER_API_KEY` or `GEMINI_API_KEY` in `web/.env` ([`.env.example`](web/.env.example) lists every setting).

### Use it from your coding agent

```sh
claude mcp add intellirag -- npx -y github:charan-rathore/IntelliRAG
```

Seven tools: `index_folder`, `index_github`, `ask`, `search`, `feedback`, `new_topic`, `sources`. They run the same retrieval, gate and packing as the console. The agent instructions are in [`skills/intellirag/SKILL.md`](skills/intellirag/SKILL.md).

## What it refuses, and where the refusal falls short

A passage can be cited only if it clears a minimum keyword-match score, shares enough of the question's distinctive words, and scores at least 62% as well as the best passage. If no passage passes, you get this:

![The live demo refusing "What production database password does it specify?" with a red Refused label and "Not in the indexed corpus."](docs/images/readme/refusal.jpg)

That works when the question shares no meaningful words with the source. It is weaker when the question uses the source's own words to ask about something the source doesn't cover. p-queue has no retry feature, but this still got an answer:

![The live demo answering "How many times does p-queue retry a failed task by default?" with unrelated quotes, and an amber line "4/6 question terms in context, not found: retry failed"](docs/images/readme/weak-refusal.jpg)

"p-queue", "task" and "default" match plenty of passages, so some cleared the bar. The only warning is the amber line: **4/6 question terms in context · not found: `retry` `failed`**. Those two words are exactly what the question is about, which is why that line appears under every answer. Matching is by words, not meaning: a paraphrase can answer a word listed as missing.

## Measured

Every number below comes from frozen runs checked into [`eval/`](eval/). No model runs in any of them; they measure whether the right evidence reached the answer.

| What was tested | Baseline | IntelliRAG | Data |
| --- | ---: | ---: | --- |
| Evidence that reached the answer, p-queue README + 3 unrelated docs | 63.3% (BM25) | **83.3%** | 15 questions, [repo-support](eval/repo-support/README.md) |
| Same, README alone | 73.3% (BM25) | 73.3% | same set |
| Questions the README can't answer that were refused | – | **5 of 5** | same set |
| Real GitHub issue → the file the fix changed, ranked first | 35.3% | **45.3%** | 170 SWE-bench Lite issues, [github-issues](eval/github-issues/README.md) |
| Same, in the top 5 | 60.6% | **65.9%** | same set |
| Code search, nDCG@10 | 42.9 (BM25) | **46.4** | 313 CoSQA queries, [code-search](eval/code-search/README.md) |
| Follow-up questions with complete evidence | 63.6% | **86.4%** | [conversations](eval/conversations/README.md) |
| Rated questions asked again, after ratings | 71.4% | **81.0%** | 14 questions × 3 wordings, [learning](eval/learning/README.md) |

![Evidence recall with and without unrelated documents, and question by question](eval/repo-support/retrieval-results.svg)

![170 real GitHub issues: the fix file in the top 1, 3 and 5 before and after code links, and every issue that moved](eval/github-issues/chart.svg)

Where it lost is published too. The opt-in "coverage-aware" packer gains one question on the clean README but loses 10 points with distractors, so it stays off by default. On held-out rewordings, one "sleep" (replaying rated questions to update memory) neither helped nor hurt (54.8% before and after).

**Regression gates.** On every push, [Web RAG quality](.github/workflows/web-quality.yml) builds and type-checks the app and runs about 500 retrieval test cases. It also replays the conversation and learning evals with `--check`, which fails the build if a number drops. The [MCP workflow](.github/workflows/mcp.yml) runs the packaged server over stdio. Retrieval takes about 0.1 ms for keywords, 4 ms to rerank and 0.4 ms to pack on a laptop CPU, before network, database or model.

## What it doesn't do yet

- **Refuse questions that reuse the source's words**, like the retry example. One fix: refuse when the question's main subject is in the "not found" list.
- **Take you to the cited passage.** Clicking `[1]` highlights the source card; opening the source shows the raw document from the top.
- **Label quotes cleanly.** Each quoted line repeats its section heading, some show raw `**`, and a card's title can name a nearby section instead of the quoted one.
- **Answer in prose on the public demo.** There is no model key or semantic search there, and you can't add sources. Both work locally.
- **Prove it beyond a few datasets.** The main eval is one README with 20 project-written questions that were looked at during development, so treat it as exploratory. The GitHub-issues and CoSQA sets are external.
- **Keep the Python reference package green.** `rag-platform/`, a reference implementation outside the served app, has failed three chunking-benchmark tests in CI since 27 Nov 2026.

## More

- [docs/DESIGN.md](docs/DESIGN.md): the pipeline stage by stage, the learning loops, and the research behind the design.
- [eval/](eval/): methods and every run, including the ones that lost.
- [docs/WEB.md](docs/WEB.md): deploying to Vercel with a database and a model key.

MIT license.
