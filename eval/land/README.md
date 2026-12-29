# Will my fix land? Does the answer hold up?

The page counts what happened to pull requests from outside and says "Sometimes." or "Mostly, yes." Someone reads that before spending a weekend, so it should still be true when they send their fix.

**The test.** For 29 projects we took only what was known on 31 August 2026: every outside pull request opened one to four months before that, and whether it was merged, closed or still waiting on that day. Then we compared the answer with what happened to the next four months' pull requests.

| | Off by, on average | Worst | Same words | One step away | Further |
| --- | ---: | ---: | ---: | ---: | ---: |
| **Now: counts the ones still waiting** | **10.5 points** | 43 | 14 of 28 | 11 | 3 |
| Before #390: closed ones only | 19.0 points | 61 | 11 | 8 | 9 |
| The same guess for every project | 14.6 points | 40 | 13 | 7 | 8 |

**What it shows**

- Our old count was worse than no count at all. It only saw pull requests somebody had closed, so a project that ignores people looked friendly.
- The new one helps, and it isn't a promise. Half the time the words would have been the same four months later.
- The big misses are projects that changed: ripgrep cleared a backlog (22% to 65%), helm stopped answering (38% to 13%). No count of the past can see that coming. The page now says how much shares move.

**What it can't tell you**

- 28 well-known projects, picked by hand. Small ones will move more. Kivy had 4 pull requests in the earlier window and was left out; GitHub's search refused facebook/react.
- GitHub gives the newest hundred for each half of a window, so busy projects are sampled.
- Someone who joined the team later is left out of both windows, which makes the earlier share a little low.
- "Merged" means GitHub says merged. Projects that land work by hand and close the pull request look stricter than they are.

`node eval/land/score.mjs` prints every project from [the counts](2026-12-29.json).
