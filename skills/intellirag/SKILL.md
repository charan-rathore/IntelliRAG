---
name: intellirag
description: Answer from a repo's docs with citations or refuse, and check a change against the rest of the repo before a pull request.
version: 0.1.0
author: Charan Rathore (charan-rathore), Hermes Agent
license: MIT
platforms: [linux, macos, windows]
metadata:
  hermes:
    tags: [RAG, Retrieval, Citations, GitHub, Documentation, MCP]
    category: research
    related_skills: [github-code-review, arxiv]
---

# IntelliRAG Skill

Answers questions about a codebase or its documentation from the passages that actually support the answer. When nothing does, it refuses, so the agent never states something the source doesn't say. Follow-up questions in one session are read together with the earlier questions on their topic. This skill does not generate prose: the agent writes the answer from the passages it is given.

## When to Use

- Questions about how a library, service or repository behaves ("does `onIdle` wait for running tasks?").
- Before citing documentation in a PR description, review comment or issue reply.
- Comparing what a dependency's README promises with how the code uses it.
- Before you commit or open a pull request, to find calls your change left behind and helpers the repo already had.
- When asked to review someone's pull request.
- Do not use it for general knowledge, or for files that are faster to read whole with `read_file`.

## Prerequisites

The `intellirag` MCP server, with Node 20 or newer. It needs no API key and no other dependencies. `EXA_API_KEY` in its `env` adds the `search_web` tool. `JEV_API_KEY` adds a second look to `check_changes` and a closer reading to `explain_change` (see below).

```yaml
# ~/.hermes/config.yaml
mcp_servers:
  intellirag:
    command: npx
    args: ["-y", "github:charan-rathore/IntelliRAG"]
    env:
      GITHUB_TOKEN: ${GITHUB_TOKEN}   # optional: raises GitHub's rate limit for index_github
```

Claude Code: `claude mcp add intellirag -- npx -y github:charan-rathore/IntelliRAG`.
Codex: add `[mcp_servers.intellirag]` with `command = "npx"` and `args = ["-y", "github:charan-rathore/IntelliRAG"]` to `~/.codex/config.toml`.

## How to Run

1. Index once per task: `index_folder` for the repository you are in (`path` defaults to the working directory), or `index_github` with `repo: owner/name` for a dependency. A repo is pinned to the commit its ref points at now.
2. Ask with one `session` id per task: `ask(question, session)`. Reuse the id for follow-ups.
3. Write the answer only from the returned passages, citing `file › heading`.
4. If the result says **REFUSED**, tell the user the source doesn't establish it. Don't answer from memory.
5. If `search_web` is listed, call it after a refusal, with the query and the goal of the search. Say its results come from the web and cite their URLs. They don't change what the source establishes.
6. Optionally call `feedback(session, ref, helpful)` on a passage, so later follow-ups lean toward the right part of the docs.

## Quick Reference

| Tool | Use |
|---|---|
| `index_folder` | Index docs and source in a local folder (`include: docs` for Markdown only) |
| `index_github` | Index a GitHub repo at a pinned commit (docs by default, `include: all` for source) |
| `ask` | Supported passages, or a refusal; reads follow-ups with the session |
| `search` | Ranked candidates before the support gate, for exploring only |
| `feedback` | Mark a passage helpful or not for this session |
| `new_topic` | Clear a session so the next question is searched on its own |
| `find_issue` | Open issues nobody is on, and for each: can they take it, does it matter, does it suit them, which files to open |
| `check_changes` | Your local changes against the rest of the repo: calls left behind, helpers written twice, conflicts with the main branch, leftovers and pasted keys. No model unless there's a `JEV_API_KEY` |
| `explain_change` | The questions a maintainer will ask, for the person to answer. Says which answers don't explain the change yet |
| `check_pull_request` | The same for a public pull request, plus earlier attempts at its issue and what to ask the author |
| `sources` | List indexed corpora and their pinned origins |

## Procedure

1. `sources` to see what is already indexed. Index only if the corpus you need is missing.
2. Ask the user's question as they phrased it. Don't add keywords yourself: the session reading does that and shows what it added under `Reading:`.
3. Read `Not mentioned in any passage:` and leave those parts of the question unanswered, or say they aren't covered.
4. For a different subject in the same task, call `new_topic` or use a new session id.

## Helping Somebody Contribute

They're here to learn, and a maintainer will ask them, not you. So:

1. `find_issue` with what they like. Show the choices and let them pick.
2. Get them to reproduce it and read the file it's in before anybody writes a fix. Ask what they think happens. Say so when it's right, and point at a line when it isn't.
3. `explain_change` with no answers gives the questions. Put them to the person, wait, and send back exactly what they wrote. If an answer isn't there yet, open the code with them. Never write it for them.
4. Their words are the description.

## The Second Look

With `JEV_API_KEY` (from typesafe.ai) or `JEV_URL` (an open decision model that speaks the same shape, on your own machine), `check_changes` also asks about each comment that may only repeat its code, each error that may be swallowed, each edit the description doesn't cover, and each code rule in the project's contributing guide. The model writes nothing. It gives a probability, and every remark has its line. Treat them as places to look, not as orders.

The key stays in the server's environment on the person's machine and is sent only to that model. Anything in the change that looks like a key is taken out first. The code in the change does go to the model's maker, so ask before turning it on for a private repository.

## Before a Pull Request

1. Search closed pull requests for the issue number too, not only open ones. If someone tried before, read why it stopped and say what's different.
2. Run `check_changes`. For each `LEFT BEHIND`, update the call or say why it still works. For each `ALREADY HERE`, read the existing function and use it if it does the same job.
3. For a bug fix, write a test that fails without the change.
4. Run `check_changes` again. An empty result means those two checks found nothing, not that the change is right.

When reviewing with `check_pull_request`, pass on what it found and where. Don't say or hint that AI wrote it: nothing here measures that.

## Pitfalls

- `search` results are candidates, not evidence. Only cite what `ask` returns.
- Passing a new session id on every call turns follow-ups back into fresh questions.
- A refusal is a result, not an error. Don't retry with paraphrases to get around it.
- Large monorepos: an index holds 4,000 files, a turn for each folder. `Not read:` names the folders that were cut. If the answer should be in one of them, index that folder (`path: packages/core`).
- Don't open a quoted file whole to double-check it. The passage is the file's own text; read around that line only if you need more.

## Verification

`ask` with a question the corpus can't answer ("What production database password does this repository specify?") must return `REFUSED` with no passages. A follow-up such as "what if it is already running?" after a question about cancelling with an AbortSignal should show `Reading: Read as a follow-up` and cite the passage about running operations.
