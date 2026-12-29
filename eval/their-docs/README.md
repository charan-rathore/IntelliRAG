# When the repo doesn't say, does the project's website?

Express, React, Redis and many others keep their docs on a website, so the files in the repo can't answer. `/ask` now offers to read that site: Tavily finds the page, Firecrawl reads it, and the line is quoted from it. No model writes anything.

## Questions from real issues: much worse

On 30 December 2026 we took 46 questions from public issues and discussions, titles as people wrote them, in projects that weren't tested before. **The code from the day before got 2 of the first 20 right.** It had 14 of 20 on questions we wrote ourselves, so that number said more about our questions than about the tool.

We fixed what was wrong on the first 30, then ran the other 16 once.

| | 30 we worked on, before | after | 16 held out, before | after |
| --- | ---: | ---: | ---: | ---: |
| **The site answers** | 20 | 20 | 12 | 12 |
| Right line | 2 | **8** | 0 | **0** |
| Right page, line not enough | 6 | 5 | 6 | 4 |
| Said no, and linked the right page | 0 | 2 | 0 | 1 |
| Said no, though the docs cover it | 6 | 5 | 3 | 4 |
| Quoted a wrong line | 6 | **0** | 3 | 3 |
| **The site doesn't answer** | 10 | 10 | 4 | 4 |
| Said no | 8 | **10** | 1 | 2 |
| Quoted a wrong line | 2 | **0** | 3 | 2 |

The "after" column for the 30 flatters us, because the fixes were made while looking at them. The held-out 16 are the fairer test: fewer wrong quotes, 5 against 6, and still no right line. Two of them got worse. Prettier's "how do I format html with tabs" used to show the tabs option and now shows a line about parsers. Bun's "minimized Docker image" used to be a no.

Yesterday's 27 questions, on the new code: 15 of 20 right (it was 14), 4 on the right page, 1 no, and 7 of 7 right noes. None that was right is wrong now.

**What was wrong, and is fixed**

- An unrelated page with no version in its address beat the right page that had one. Versions are now compared only between copies of the same page.
- It read pages marked deprecated, the source files docs are built from, and what users upload next to the docs, such as templates and plugins.
- "The closest line" was shown when it shared half the question's words or fewer. One of 14 was the answer, and the page still offered to copy it as a reply. Now it says no and links the page.
- The project's own name counted as a word in common, so "how do I run `zig test`" matched `bun test`.
- Long examples were judged by lines nobody was shown, and cut before the line that mattered.
- "[Windows]" was dropped from an issue's title as if it were a label.

**What still fails**

- People and docs use different words. Nobody wrote "whitelisted" or "subpath" in the docs, and matching words can't know they mean `metric_relabel_configs` and `N8N_PATH`.
- With a short question, two words out of three is enough to be quoted, and the third can be the one that matters: "minimized", "tabs".
- A site with several products mixes them up. "How to cite Pydantic" finds citations in Pydantic AI.
- "How can I activate my template" (n8n) no longer gets a wrong line, but it doesn't get an answer either.

**Tried, and not used:** giving rare words more weight. Over 324 settings it was no better than counting words.

[All 46, before and after, plus the two weak spots we knew of](2026-12-30.json). The search and the pages were fetched once and run through both versions of the code. One person marked them, by reading the page.

## Questions we wrote ourselves

**The test.** 27 questions about well-known projects: 20 their site answers, 7 it doesn't ("Does it work with COBOL?"). Each result was read by hand on 29 December 2026.

| | Count |
| --- | ---: |
| Right line, with the example where the page has one | 14 of 20 |
| Right page, but the line alone isn't enough | 5 of 20 |
| Missed: said no, though the docs cover it | 1 of 20 |
| Said no when the site has no answer | 7 of 7 |

**What it shows**

- The search's score separated these two groups: every page we quoted scored 0.70 or more, and nothing scored over 0.50 on the seven. On real issues it didn't: pages that answer scored from 0.31, and pages that don't went up to 0.73. We read pages from 0.50, and the words on them decide.
- The miss is Postgres, "How do I back up only one table?". The best page offered was for version 9.4 and about another tool, and quoting it would have said it can't be done. A no is better than that.
- Asking for ten results matters. With three, Express gave only pages in other languages and Hugo only its forum.
- Quoting with our own search, without Tavily's passages, picked the wrong line on several of these. Now Tavily says which passage is about the question, and only words found on the page are shown.

**What it can't tell you**

- The first cut, 0.60, was chosen on these same 27 questions, and so was the way a line is picked. New questions did worse, as the table above shows.
- One person marked the results. "Right line" means a reader could act on it.
- When a site keeps docs only for an old version, that's what gets quoted. The page says which version.

[Every question and where its line came from](2026-12-29.json). The pages' text isn't copied here.
