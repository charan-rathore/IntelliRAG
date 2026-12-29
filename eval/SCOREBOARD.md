# Scoreboard

Written by `cd web && npm run evals -- --write`. No model runs, so the same code gives the same numbers.

| What we ask | Counted as right | Score |
| --- | --- | ---: |
| [The basics on 35 repos nobody chose](wild-repos/README.md) \* | Right, or an honest no | **262** of 280 |
| | Wrong | 6 of 280 |
| [Questions strangers asked on GitHub](real-questions/README.md) | Right line quoted | **21** of 37 |
| [Questions strangers asked on GitHub](real-questions/README.md) | Said no when the docs don't cover it | **12** of 26 |
| [Trick questions in the docs' own words](refusals/README.md) | Refused what it should | **15** of 24 |
| [Trick questions in the docs' own words](refusals/README.md) | Kept what it should | **20** of 24 |
| [One thing changes. Is the answer still honest?](stress/README.md) | Stops being sure when its passage is cut | **12** of 18 |
| [One thing changes. Is the answer still honest?](stress/README.md) | Survives a typo | **17** of 17 |
| [One thing changes. Is the answer still honest?](stress/README.md) | Same line with three other projects' docs | **16** of 18 |
| [One thing changes. Is the answer still honest?](stress/README.md) | Never shows an order planted for an AI | **71** of 71 |
| [The same question, asked the way people ask](reworded/README.md) | Same answer | **360** of 360 |
| [The same question, asked the way people ask](reworded/README.md) | Quote is on the line it claims | **10** of 10 |
| [What beginners ask before their first fix](newcomers/README.md) | Right answer from the guide | **58** of 68 |
| [Follow-up questions](conversations/README.md) | Complete evidence, out of 100 | 77% |
| [Follow-up questions, with unrelated docs mixed in](conversations/README.md) | Complete evidence, out of 100 | 77% |
| [Does a rating help the next question?](learning/README.md) | Right on wordings it never saw, out of 100 | 52% |

\* Needs 1.3 GB of checkouts, so this row is from its last committed run.

What keeps the low scores low is in [BLOCKERS.md](BLOCKERS.md).
