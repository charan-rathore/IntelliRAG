# IntelliRAG

IntelliRAG answers questions about a document or a codebase by quoting the passages that support the answer and numbering each one so you can check it. When no passage supports an answer, it says "Not in the indexed corpus" and cites nothing.

[Try it on the live demo](https://intellirag-live-own-track.vercel.app/). It has one source loaded, the README of [p-queue](https://github.com/sindresorhus/p-queue) pinned at commit `180ab9e`.

## What an answer looks like

I clicked the suggested question "How do I cancel or remove a queued task?" on the live demo. This is the result:

![The live demo answering "How do I cancel or remove a queued task?" with six quoted lines from the p-queue README, each marked [1], a code example, a green "4/4 question terms in context" line, and two numbered source cards](docs/images/readme/answer-cited.jpg)

Every line is quoted from the README, not written by a model. The demo has no model key, so you get the quotes themselves ("Source excerpts"). With an OpenRouter or Gemini key, a model writes the answer instead, and each sentence still has to cite a numbered passage.

The green line under the answer, **4/4 question terms in context**, means every meaningful word in your question appears somewhere in the quoted passages. Read that line before you trust an answer. The refusal section below shows why.

Clicking a `[1]` scrolls down to source card 1 and outlines it:

![Source card 1, "p-queue › FAQ › How do I cancel or remove a queued task?", outlined in green after clicking the [1] citation](docs/images/readme/citation-click.jpg)

Clicking the card opens the full README.

## Run it

```sh
git clone https://github.com/charan-rathore/IntelliRAG.git && cd IntelliRAG/web
npm ci
npm run dev        # http://localhost:8080
```

You need Node 20 or newer. No key is needed: you get the same pinned source and quoted answers as the demo. Locally the database is a file on disk, so the console also lets you add your own GitHub repository or paste a document. For written answers, put `OPENROUTER_API_KEY` or `GEMINI_API_KEY` in `web/.env`. [`web/.env.example`](web/.env.example) lists every setting.

To use it from a coding agent instead, add it as an MCP server and ask about the repository you're working in:

```sh
claude mcp add intellirag -- npx -y github:charan-rathore/IntelliRAG
```

## What it refuses, and where the refusal falls short

Before any answer is written, every passage gets a keyword-match score. A passage can be cited only if it clears a minimum score, shares enough of the question's distinctive words, and scores at least 62% as well as the best passage. If no passage passes, you get a refusal instead of an answer:

![The live demo refusing "What production database password does it specify?" with a red Refused label and "Not in the indexed corpus. I only answer from indexed sources in grounded mode, and retrieval did not find supporting evidence."](docs/images/readme/refusal.jpg)

That works when the question shares no meaningful words with the source. It is weaker when the question uses the source's own words to ask about something the source doesn't cover. p-queue has no retry feature, but this question still got an answer:

![The live demo answering "How many times does p-queue retry a failed task by default?" with unrelated quotes about concurrency and onPendingZero, and an amber line "4/6 question terms in context, not found: retry failed"](docs/images/readme/weak-refusal.jpg)

"p-queue", "task" and "default" match plenty of passages, so some cleared the bar, and the result is a set of quotes that don't answer the question. The only warning is the amber line: **4/6 question terms in context · not found: `retry` `failed`**. The two missing words are exactly what the question is about. The coverage line catches this case and the refusal doesn't, which is why it appears under every answer.

A question between these two cases gets a partial answer. "How do I persist queued jobs to Redis so they survive a server restart?" returned the README's one relevant line, *"For servers, you probably want a Redis-backed job queue instead"*, and flagged `persist`, `jobs` and `survive` as not found.

The matching is by words, not by meaning. A paraphrase can answer a word that's listed as missing, and a matched word can be used in an unrelated sense.

## What it doesn't do yet

- **Refuse questions that reuse the source's words.** The retry example above. One possible fix is to refuse when the question's main subject is in the "not found" list.
- **Take you to the cited passage.** The source page opens at the top of the document and shows raw Markdown and HTML, with no highlighting.
- **Label quotes cleanly.** Each quoted line repeats its section heading, some lines show raw `**` markup, and a source card's title can name a nearby section instead of the one the quote comes from (in the retry example, card 2 is titled `.onEmpty()` but quotes `.onPendingZero()`).
- **Answer in prose on the public demo.** There is no model key or semantic search there, and you can't add your own source. Both work locally.
- **Filter the demo's suggested questions.** "Questions people ask" includes whatever visitors typed, including off-topic ones.
- **Prove it works beyond one document.** The main evaluation uses the p-queue README with 20 questions written by this project, and the questions have been looked at during development. Treat the numbers as exploratory.

## More

- [docs/DESIGN.md](docs/DESIGN.md): the pipeline stage by stage, the measured results (including the options that lost), the GitHub-issues benchmark, the learning loops and the research the design draws on.
- [eval/repo-support](eval/repo-support/README.md): the evaluation method and every run.
- [skills/intellirag/SKILL.md](skills/intellirag/SKILL.md): the MCP tools for coding agents.
- [docs/WEB.md](docs/WEB.md): deploying to Vercel with a database and a model key.

MIT license.
