# The first question a newcomer types

Someone who has never seen a repo asks what it is. The landing got that wrong. Search looks for the question's words, and "what does it do?" has none.

Measured on the READMEs of the 165 packages in `web/node_modules` (24 of them for the first two "before" figures), asked the way a visitor would:

| Question | Before | After |
| --- | --- | --- |
| "what does it do?" answered | 0 of 24 | 163 of 165 |
| "what is X?" answered | 23 of 24, often with a badge link | 165 of 165 |
| the quote points at a line in the file | not measured | 162 of the 163 answers |

"Answered" means it quoted something. Reading all 163, nearly all are the package's own description. A few open with something weaker, such as a list heading or a definition.

The rule: a README says what it is in its first real sentence. `introLine()` in `web/src/lib/readme-asks.ts` skips badges, link lists, tables, credits and install sections, then quotes that sentence. It only answers when the question is about the repo itself.

## The other usual questions

Same 165 READMEs. "Mentions it" is a loose word match, so not every file in that column has an answer. "Made up" counts answers quoted from files that never mention it at all.

| Question | Mentions it | Answered before | Answered now | Made up before | Made up now |
| --- | --- | --- | --- | --- | --- |
| "is it free?" | 134 | 24 | 86 | 0 | 0 |
| "how do i use it?" | 150 | 104, mostly prose | 136, with code | 4 | 0 |
| "show me an example" | 143 | 83 | 136, with code | 4 | 0 |
| "who made this?" | 70 | 19 | 36 | 13 | 4 |
| "what node version do i need?" | 31 | 24 | 18 | 65 | 2 |
| "how do i contribute?" | 43 | 34 | 31 | 1 | 0 |

Some of the 4 left on "who made this?" are real ("built by Evil Martians"), which the loose match misses. The last two answer slightly less often and stop guessing. Each answer comes from the place READMEs keep it; if that place is empty, the page says "It doesn't say."

**Known fault, older than this change**: "what are the opening hours?" is answered in 30 of the 165 files, because they contain "open an issue". The simple fix would also refuse "what is the retry policy?", so it is left alone.
