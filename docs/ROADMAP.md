# What's next

[docs/GOALS.md](GOALS.md) has the numbers we're trying to move. This page is the work behind them, most useful first. Want one? Comment on the issue, or open one if there isn't any yet.

## Answers

- **Stop refusing when the right passage already came first** ([#288](https://github.com/charan-rathore/IntelliRAG/issues/288)). It has to win on questions it was not tuned on, without refusing less when the docs really don't cover something.
- **Find the safe way to pause a queue when it's asked in plain words** ([#188](https://github.com/charan-rathore/IntelliRAG/issues/188)). The words in the question and the words in the docs don't match.
- **Record which model really answered** ([#273](https://github.com/charan-rathore/IntelliRAG/issues/273)). We store the one we asked for.

## Speed and scale

- **Search meaning vectors inside the database** ([#271](https://github.com/charan-rathore/IntelliRAG/issues/271)). They're stored as text today, so the app has to do the comparing.

## Finding issues

- **Put the right file first more often.** The issue page gets it first for 40% of 170 real bugs, the full search for 45%. [How it's measured](../eval/issue-finder/README.md).

## Reach

- **Put the Chrome extension in the store.** For now you load it from a folder.

## Rules that don't change

- Keep every test case when tuning, and write down what lost as well as what won.
- When the evidence isn't there, say no.
- Nothing a visitor types is kept.
