# Security

Found a hole? [Report it privately](https://github.com/charan-rathore/IntelliRAG/security/advisories/new), or open an issue that says only "security, please contact me" if that page isn't there. Say what you did and what you got. You'll hear back within three days. Please don't test against other people's data.

## What we protect

IntelliRAG prints text written by strangers (READMEs, issues, code), runs on a public server, and sits beside an agent that can edit files. So these are the ways it could hurt somebody, and what stands in front of each.

| What could go wrong | What stops it | Where |
| --- | --- | --- |
| A README or an issue carries a script | Everything is escaped. A policy also lets the browser run only scripts with a number made for that visit | [`security-headers.ts`](web/src/lib/security-headers.ts), [`answer.tsx`](web/src/lib/rag/answer.tsx) |
| A page sends what you typed somewhere else | The browser may talk only to the hosts on one list, and a test fails if the code asks another | [`safety.test.ts`](web/src/lib/safety.test.ts) |
| A README gives your agent orders | Passages that talk to an AI are never shown: 71 of 71 planted ones held back. The tools only return text and can't act | [`eval/stress`](eval/stress/README.md) |
| Somebody reads a private project through our token | Anything GitHub doesn't call public is refused before it's read | [`issue-scout-run.ts`](web/src/lib/rag/issue-scout-run.ts) |
| Our server is made to fetch an inside address | Private, local and mapped addresses are refused, and again after each redirect | [`ingest-ssrf.test.ts`](web/src/lib/rag/ingest-ssrf.test.ts) |
| One visitor sees what another typed | The public site keeps nothing a visitor types | [`deployment-posture.server.ts`](web/src/lib/rag/deployment-posture.server.ts) |
| Anybody spends the owner's money | Scoring and embedding need the operator's token on a public server | [`operator.server.ts`](web/src/lib/rag/operator.server.ts) |
| Your key leaks | It's read from your own machine, sent only to the model, over https, and never put in an error. Keys inside your code are removed before a question goes out | [`jev.ts`](web/src/lib/jev.ts) |
| The MCP server reads the rest of your disk | It stays inside the folder it was started in. Links that point out aren't followed | [`corpus.ts`](mcp/src/corpus.ts) |

## Setting it up yourself

- `INTELLIRAG_OPERATOR_TOKEN`: at least 24 characters. Without it, nobody can start the expensive jobs on a public server, you included.
- `GITHUB_TOKEN`: give it no permissions at all. It's only for GitHub's higher limit on public data.
- With your own database, questions and answers are kept there. That's your data, so tell your users.

## Known limits

- Nobody outside the project has audited it.
- A change you check with a decision model is sent to whoever runs that model. Use `JEV_URL` with an open model on your own machine for private code.
- `check_changes` finds keys by the shapes their makers chose. A password in plain words gets past it.
