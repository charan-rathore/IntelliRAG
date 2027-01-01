<p align="center">
  <img src="docs/images/brand/intellirag-mark-animated.svg" width="80" alt="IntelliRAG mark: a citation bracket around a passage, one line highlighted">
</p>

<h1 align="center">Intelli<b>RAG</b></h1>

<p align="center">
  <b>Go from reading your first line of a big repo to being someone its maintainers know.</b><br>
  Practice on real bugs, ask any repo a question and get the line that answers it,<br>
  and find an issue nobody else is already fixing. No sign-in, no key, and nothing you type is kept.
</p>

<p align="center">
  <a href="https://tryintellirag.vercel.app/"><b>Open it</b></a> ·
  <a href="https://tryintellirag.vercel.app/practice">Practice on a real bug</a> ·
  <a href="https://tryintellirag.vercel.app/first-contribution">First pull request</a> ·
  <a href="#add-it-to-your-ai">Use it from Claude Code or Codex</a>
</p>

<p align="center">
  <a href="https://github.com/charan-rathore/IntelliRAG/actions/workflows/web-quality.yml"><img alt="Web RAG quality" src="https://github.com/charan-rathore/IntelliRAG/actions/workflows/web-quality.yml/badge.svg"></a>
  <a href="https://github.com/charan-rathore/IntelliRAG/actions/workflows/mcp.yml"><img alt="MCP server" src="https://github.com/charan-rathore/IntelliRAG/actions/workflows/mcp.yml/badge.svg"></a>
  <img alt="MIT license" src="https://img.shields.io/badge/license-MIT-black">
</p>

<a href="https://tryintellirag.vercel.app/"><img alt="Asked 'hey, how do I cancel a task? thanks!', IntelliRAG quotes the p-queue README and opens it at line 885, highlighted, next to a reply ready to paste on GitHub." src="docs/images/readme/home.jpg"></a>

## The way in

| | You want to | Go to |
| --- | --- | --- |
| | Learn git without breaking anything | [**Learn git**](https://tryintellirag.vercel.app/git): type real commands in five real situations and watch the branches move. Then use the same idea to pin an AI model |
| | Undo any attempt, and show how you got to the fix | [**git trail**](https://tryintellirag.vercel.app/trail): one file you add to git. It keeps your files at every test run, and [prints an account](integrations/trail/) a mentor can ask about |
| 1 | Get good at reading other people's code | [**Practice**](https://tryintellirag.vercel.app/practice): find the broken line in 12 real bugs from pytest, Vite, ripgrep, Click and more |
| 2 | Understand one project | [**Ask a repo**](https://tryintellirag.vercel.app/ask): plain words in, the exact line of its docs out |
| 3 | Find something to fix | [**Find an issue**](https://tryintellirag.vercel.app/issues): only ones without an open pull request, untried issues before ones many people gave up on, why each one matters, the files to open first, and the test that goes with them |
| 4 | Get it merged, then do it again | [**First pull request**](https://tryintellirag.vercel.app/first-contribution): every command filled in for your project, and what to do after |
| | Know if a project merges work from strangers | Change `github.com` to [`tryintellirag.vercel.app`](https://tryintellirag.vercel.app/pandas-dev/pandas) in any address: what happened to every pull request sent there, and whether that issue is taken |
| | Know if an AI made something up | [**Check an answer**](https://tryintellirag.vercel.app/check): every file, function and command it named, looked up in the code |
| | See what a pull request missed | [**Review a PR**](https://tryintellirag.vercel.app/review): who tried before, what still calls the old code, what was already written, and a whole queue sorted by whose turn it is |
| | Know whose turn it is | [**Your username**](https://tryintellirag.vercel.app/review) on the same page: which of your open pull requests wait on you, and when one follow-up is fair |
| | Ask all of this on GitHub itself | [**The Chrome extension**](integrations/chrome/): one button on issues, pull requests and the queue. Not in the store yet, so you load it from a folder |
| | Get those checks on every pull request | [**Prove the test**](integrations/prove/): a GitHub Action that says if the issue was tried before, and if the new tests fail without the fix |

### Practice on bugs that are already fixed

Each one is shown as it was the day before the fix. You click the line you'd change. Hints are about that exact code, and the answer waits until you've tried. Then you see the real fix, the test that came with it, and why it happened.

<a href="https://tryintellirag.vercel.app/practice"><img alt="A real pytest bug, played through. A wrong guess at line 126 gets a note saying why it's wrong, a hint narrows it down, line 124 is right, and the real fix appears with the reason it happened." src="docs/images/readme/practice.gif"></a>

### Catch what an AI invented

We asked an AI how Ollama works, from memory. It sounded right. 5 of the 20 files and functions it named don't exist.

<a href="https://tryintellirag.vercel.app/check"><img alt="An AI's answer about Ollama, checked. A row of 20 squares, 15 green and 5 red. In the text, real names are green and link to their line, and the five invented ones are struck out." src="docs/images/readme/check.jpg"></a>

Paste any answer and get this back, with every real name linked to its line. No AI does the marking: a small [Rust program](crates/proofread/) looks each name up in the code as it is today.

## New, and built to be used in public

The short address is the product now: [tryintellirag.vercel.app](https://tryintellirag.vercel.app/). Paste its MCP link into any AI that takes one, open it on GitHub through the Chrome extension, or change `github.com` to `tryintellirag.vercel.app` in a repo address to see whether that project merges work from strangers.

It is also built for the day many people arrive at once. Pages come from cache, shared threads are read once, one address cannot use up GitHub's limit for everybody, and hostile text is calmed down before it can hold the server. If an answer is wrong, you can say so on the page. Nothing you type is kept.

## Does it work?

| On real questions and bug reports | Without it | With it |
| --- | --- | --- |
| Right file first, 170 bug reports from pytest, sphinx, scikit-learn and django | 35% (text match) | **45%** |
| Right test first, for a file about to change, 2,830 changes in six projects | 33% (its name) | [**54%**](eval/which-test/README.md) |
| Follow-up questions that kept everything they needed | 64% (no memory) | **86%** |
| Says no when the docs don't cover it, 48 real questions | 1 of 48 (plain search) | **25 of 48** |
| Same answer however the question is worded, 1,980 rewordings | 88% (before we fixed it) | **100%** |
| Wrong names caught by the checker, planted on purpose | | **287 of 287** |
| Calls left behind when a function is taken away, planted in 10 projects | | **1,771 of 1,868** |

The first row is the full search with a pasted bug report. The quicker version on the [Find an issue](https://tryintellirag.vercel.app/issues) page gets the right file first for [40%](eval/issue-finder/README.md).

Being careful costs it some finds, and the [full comparison](eval/plain-search/README.md) shows how many. That trade is the point: a plain no beats a polite guess. [Every result, including the ones we lost](eval/README.md), can be rerun, and the main ones run on every push.

## How it fits together

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/diagram/how-it-fits-dark.png">
  <img alt="System diagram. Once per source: a repo, its docs and issues are cut by section and by function and indexed in Postgres. Every question arrives from you through the web API or from your agent through the MCP server, and goes through one engine: search, rank, gate. If enough evidence passes, any model writes the answer from those lines only. If nothing passes, it says no and no model is called. If the model fails, the lines are quoted instead. Ratings help the next search, and evals replay on every push." src="docs/diagram/how-it-fits.png">
</picture>

The check comes before the model. If the model fails after that, you still get the lines themselves.

| Where | What |
| --- | --- |
| [`web/`](web/) | The site and the engine behind it (`web/src/lib/rag`) |
| [`web/src/lib/web-search`](web/src/lib/web-search/) | Web search, for when a project's docs don't answer. One small file per provider |
| [`mcp/`](mcp/) | The same engine as a tool your coding agent can call |
| [`crates/proofread`](crates/proofread/) | The answer checker, in Rust |
| [`eval/`](eval/) | Every test set, run and result |
| [`rag-platform/`](rag-platform/) | An earlier version in Python, outside the site ([docs](docs/PYTHON-PLATFORM.md)) |

## Run it

```sh
git clone https://github.com/charan-rathore/IntelliRAG.git && cd IntelliRAG/web
npm ci
npm run dev        # http://localhost:8080
npm test           # unit, retrieval and landing tests
```

You need Node 20 or newer, and no key. The database is a folder on your disk. If you want answers written by a model as well as quoted, put `OPENROUTER_API_KEY` or `GEMINI_API_KEY` in `web/.env` ([`.env.example`](web/.env.example) lists every setting).

### When the docs don't say

IntelliRAG tells you no instead of guessing. With an [Exa](https://exa.ai) key in `EXA_API_KEY`, it then offers to search the web, and shows what it finds as links from other sites, never as the project's own answer. Tavily works too: it looks through the project's own issues, releases and discussions first, and says nothing when the best page it finds is a poor one. With Tavily it also reads the project's own website first and quotes the line, with a link that opens there. When the line only comes near, it says no and links the page. It's early: [on questions from real issues it's right far less often than on ones we wrote](eval/their-docs/README.md), 8 of 20 against 15 of 20, measured with a [Firecrawl](https://firecrawl.dev) key reading the pages. With no key, the button isn't there and nothing else changes.

### Add it to your AI

**ChatGPT, Claude, or anything that takes an MCP server by its link:** no install, no sign-in.

```
https://tryintellirag.vercel.app/mcp
```

It finds free issues, quotes a repo's docs, says what a pull request missed and sorts a maintainer's queue. [Where to paste it, and one-press buttons for Cursor and VS Code](https://tryintellirag.vercel.app/connect).

**Claude Code** gets more, because this one can read your folder. One line inside Claude Code adds the tools and the skill that says when to use them:

```
/plugin install intellirag --marketplace charan-rathore/IntelliRAG
```

An answer is about 5,000 characters. The files it quotes are about 53,000, opened whole ([how that was measured, and what it still gets wrong](eval/code-answers/README.md)).

**Other agents in a terminal** take the tools on their own:

```sh
claude mcp add intellirag -- npx -y github:charan-rathore/IntelliRAG
```

Seven tools answer questions the way the site does, with the line or a plain no: `index_folder`, `index_github`, `ask`, `search`, `feedback`, `new_topic`, `sources`. Three help somebody contribute: `find_issue` says which issues are free and why each one matters, `will_it_land` counts what happened to everybody else who sent that project a fix and says what to do when nobody answers, and `explain_change` asks the person, not the agent, what a maintainer would ask. Two check changes: `check_changes` before you open a pull request, `check_pull_request` when you review one. Neither uses a model, unless you give it a [decision-model key](skills/intellirag/SKILL.md#the-second-look) of your own. It stays on your machine. Start it with `EXA_API_KEY` or `TAVILY_API_KEY` set and there's `search_web` too, for after a no. The agent instructions are in [`skills/intellirag/SKILL.md`](skills/intellirag/SKILL.md).

## Help out

Broken answer? [Open an issue](https://github.com/charan-rathore/IntelliRAG/issues/new) with the repo and the question, and that's enough to go on. Want to add a practice bug? Pick a merged fix that's under ten lines and has a test, and add it to [`bugs.ts`](web/src/lib/practice/bugs.ts). [CONTRIBUTING.md](CONTRIBUTING.md) has the setup, the checks and where things live.

## More

- [What we measure](eval/README.md): methods, every run, and the limits
- [Design](docs/DESIGN.md): each stage, and the research behind it
- [What's next](docs/ROADMAP.md), and [the numbers we're trying to move](docs/GOALS.md)
- [Put it on Vercel](docs/WEB.md) with a database and a model key

MIT licence.
