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
  <a href="https://intellirag-live-own-track.vercel.app/"><b>Try it</b></a> ·
  <a href="#run-it">Run it</a> ·
  <a href="#use-it-from-your-coding-agent">Use it from Claude Code or Codex</a> ·
  <a href="eval/README.md">What we measure</a>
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

A chat model answers either way, and its wrong answers usually arrive with sources attached. IntelliRAG checks whether the evidence exists **before** any model runs. No evidence, no answer. Ask the p-queue or node-redis docs anything on the [live page](https://intellirag-live-own-track.vercel.app/), or drop in a file of your own. It runs in your browser, with no key.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/readme/cards-dark.jpg">
  <img alt="Five cards: every answer shows its line; or a straight no; follow up like a person; still works when the AI doesn't; tell it what was right." src="docs/images/readme/cards-light.jpg">
</picture>

## Start from a bug report

Give it a repo and it finds open issues you could fix, points at the file to open first, and marks every claim on the reporter's own words. This is a real pytest issue, and the file it picks first is the one the merged fix changed.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/readme/issue-dark.jpg">
  <img alt="A real pytest bug report on the left with the error, operating system and version highlighted. On the right, five steps from reading the report to how it was really fixed, with a thread from the highlighted error to the line that uses it." src="docs/images/readme/issue-light.jpg">
</picture>

## Does it work?

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/readme/results-dark.jpg">
  <img alt="45% right file first on 170 real bug reports, against 35% for text match. 86% of follow-up questions with everything they need, against 64% without memory. 54% of 63 questions strangers asked on GitHub answered or refused correctly, against 43% before the new gate." src="docs/images/readme/results-light.jpg">
</picture>

Every number compares IntelliRAG with a baseline on the same questions, and the main ones are checked on every push. On two libraries nobody tuned for, it says no correctly 25 times out of 48, where plain search manages 1. Plain search still finds the right passage more often, 22 times against 15, and that is what we're fixing next.

[Every result, including the ones we lost, and what it can't do yet](eval/README.md).

## How it fits together

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/diagram/how-it-fits-dark.png">
  <img alt="System diagram. Once per source: a repo, its docs and issues are cut by section and by function and indexed in Postgres. Every question arrives from you through the web API or from your agent through the MCP server, and goes through one engine: search, rank, gate. If enough evidence passes, any model writes the answer from those lines only. If nothing passes, it says no and no model is called. If the model fails, the lines are quoted instead. Ratings help the next search, and evals replay on every push." src="docs/diagram/how-it-fits.png">
</picture>

The check comes before the model. If the model fails after that, you still get the lines themselves.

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

## More

- [What we measure](eval/README.md): methods, every run, and the limits
- [Design](docs/DESIGN.md): each stage, and the research behind it
- [Put it on Vercel](docs/WEB.md) with a database and a model key

MIT licence.
