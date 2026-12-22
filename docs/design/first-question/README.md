# The first question a newcomer types

Someone who has never seen a repo asks what it is. The landing got that wrong. Search looks for the question's words, and "what does it do?" has none.

Measured on the READMEs of the 165 packages in `web/node_modules` (24 of them for the first two "before" figures), asked the way a visitor would:

| Question | Before | After |
| --- | --- | --- |
| "what does it do?" answered | 0 of 24 | 163 of 165 |
| "what is X?" answered | 23 of 24, often with a badge link | 165 of 165 |
| the quote points at a line in the file | not measured | 162 of the 163 answers |

"Answered" means it quoted something. Reading all 163, nearly all are the package's own description. A few open with something weaker, such as a list heading or a definition.

The rule: a README says what it is in its first real sentence. `introLine()` in `web/src/lib/landing-ask.ts` skips badges, link lists, tables, credits and install sections, then quotes that sentence. It only answers when the question is about the repo itself.

**Known fault, older than this change**: "what are the opening hours?" is answered in 30 of the 165 files, because they contain "open an issue". One shared word is not enough evidence there.
