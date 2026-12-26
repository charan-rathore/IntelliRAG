# Contributing

You don't need permission to start. Comment on the issue that you're on it, so nobody does it twice, and open the pull request when it's ready.

## Report something

A wrong answer is the most useful report there is. [Open an issue](https://github.com/charan-rathore/IntelliRAG/issues/new) with the repo you asked about, the question, what it said, and what it should have said.

## Set up

```sh
git clone https://github.com/charan-rathore/IntelliRAG.git && cd IntelliRAG/web
npm ci
npm run dev        # http://localhost:8080
```

Node 20 or newer. No key and no database to install.

## Where things live

| To change | Look in |
| --- | --- |
| How an answer is found, or refused | `web/src/lib/rag/` |
| Which issues are free, and the plan for one | `web/src/lib/rag/issue-scout.ts` |
| What a project's contributing guide asks for | `web/src/lib/contributing-facts.ts` |
| Web search | `web/src/lib/web-search/` |
| Pages | `web/src/routes/` |
| The tools coding agents call | `mcp/src/` |
| The answer checker, in Rust | `crates/proofread/` |

### Add a web search provider

1. Copy `web/src/lib/web-search/tavily.ts` and change the address, the headers and how a result is read.
2. Add it to `PROVIDERS` in `index.ts`. The first one with a key is used.
3. Add its key to `web/.env.example` and a test to `web-search.test.ts`. No test may use the network.

## Before you open the pull request

```sh
npm run test:rag               # from web/: the engine
npm test                       # from web/: everything
npm run mcp:build              # from the root, if you touched mcp/src or anything it bundles
npm run mcp:test               # from the root
```

- Write the test first and see it fail. Use the words of the real report when there is one.
- Change only what the issue needs.
- Say the problem, the fix, and why it's the right place, in a line each.
- AI help is fine. Say so, and be able to explain every line.

By contributing you agree that your work is under the [MIT licence](LICENSE).
