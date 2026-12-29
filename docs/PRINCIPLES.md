# How we decide

Seven rules, in order. When two of them clash, the higher one wins. Each came from something that went wrong here, and each says how to check it.

1. **Show the line, or say no.** An answer without its source is worse than no answer. *Check:* `npm run evals`, "Quote is on the line it claims".
2. **What people see is true.** No number without a run behind it, no picture that claims something the code doesn't do. *From:* the git page drew a push as a merge.
3. **Measure before you build, and keep what lost.** A good idea is a guess until it beats what we have on questions it hasn't seen. *From:* a small meaning model told right answers from wrong ones worse than plain word matching (0.60 against 0.78), so it isn't used.
4. **Fix the cause, not the case.** If a fix names a repo, it isn't a fix. *Check:* new repositories every day ([`eval/fresh`](../eval/fresh/README.md)).
5. **Read it from where it lives.** A version comes from the manifest and a licence from its file, not from a search for the word. *From:* "what's the latest version" quoted a line about the updater.
6. **Ask for less.** Fewer requests, less code, fewer words, no account. Never fetch the same thing twice. *Check:* a second visit downloads nothing that hasn't changed.
7. **A newcomer can act on it.** Someone on their first day should know what to do next without a glossary.

## What the agent may decide alone

| Alone | Ask first |
| --- | --- |
| Fixes with a test that failed before | Anything that costs money or needs a new account |
| New evals, and cases added to them | Making an eval easier, or deleting a case |
| Copy and layout inside a page that exists | A new home page, name or logo |
| Merging here once CI is green | Anything posted under a person's name elsewhere |

A rule changes when it has led us wrong twice. Write down what happened next to it.

## Space on the page

Space is either quiet on purpose or it holds something true.

- A waiting screen has the shape of the answer and fills with what has already come back: real issue titles, real file names. No made-up shimmer standing in for progress.
- Before adding a picture to an empty corner, look for a fact the visitor needs that is missing or sitting somewhere worse.
- Look at every state, not only the first one: waiting, one result, none, an error, 390 px.
