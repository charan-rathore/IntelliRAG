# When the repo doesn't say, does the project's website?

Express, React, Redis and many others keep their docs on a website, so the files in the repo can't answer. `/ask` now offers to read that site: Tavily finds the page, Firecrawl reads it, and the line is quoted from it. No model writes anything.

## Can a small model pick the line? Not well enough to ship

On 30 December 2026 we froze 30 more questions from issues and discussions in 22 projects (Python, Go, Rust, JavaScript, C++, two without a website). The right line, or "no answer", was written down and pushed before any of our code saw them. So was the rule for shipping. Then they were run once.

| 28 with a website | Today | With the model |
| --- | ---: | ---: |
| **The docs answer** | 19 | 19 |
| Right line | 3 | **2** |
| Right page, line not enough | 0 | 1 |
| Quoted a wrong line | 2 | **0** |
| Said no, though the docs cover it | 14 | 16 |
| **The docs don't answer** | 9 | 9 |
| Said no | 9 | 9 |

**It isn't shipped.** It took away both wrong quotes, and also one of three right ones. Two fewer wrong quotes out of 28 is too few to call a win.

**The real problem is earlier.** The page with the answer was read for only 6 of the 19. For 8 more it was among the ten pages the search had already returned, and we didn't open it. For the last 5 the search didn't return it. No picker can quote a page nobody read. (For restic, one of the 8, that page is a forum thread, which we skip on purpose.)

**What was tried**, on the 48 development questions, 34 with an answer. A pattern written for each question marked these, so they don't match the hand-marked table below.

| | Right | Wrong | Right no, of 14 |
| --- | ---: | ---: | ---: |
| Today: count shared words | 13 | 9 | 12 |
| Words pick, cross-encoder can veto (cut-off 2) | **16** | **4** | 13 |
| Words pick, MiniLM embeddings can veto (0.5) | 14 | 4 | 14 |
| Words pick, EnergeticAI embeddings can veto (0.4) | 15 | 8 | 12 |
| Tavily's advanced search, words pick, cross-encoder can veto | 13 | 8 | 11 |

- **Letting a model choose the line was no better than counting words.** With no cut-off, on the same two pages, words put the right line first 16 times, the cross-encoder 14 and MiniLM 13. The cross-encoder likes echoes too. In a check with three made-up lines, "whitelisted metrics" scored -9.7 against one about `metric_relabel_configs`, and +2.9 against one that only says Prometheus scrapes metrics.
- **Reading more pages** put the answer within reach for 30 of 34 instead of 24, but brought in more wrong lines, so the total didn't improve.
- **Asking again with the project's own headings** was tried on the 10 questions where the right page wasn't read. It found the page for 4, and a line for one, which was a link list.
- **It would have fitted.** ms-marco-MiniLM-L-6-v2 is 23 MB as int8, plus 46 MB for onnxruntime. It loads in 0.1 s and took at most 0.44 s a question on two cores, not on the server. EnergeticAI took up to 5 s.

**What still fails**

- Pages the search scores under 0.5 are never opened. Five of the 19 stopped there, such as `mkdocs-material`'s select button and Helix's key map.
- For GORM the search mostly returned translations of the right page. Those are skipped, and the English page isn't looked for.
- restic's docs are on readthedocs, but the repo names restic.net, which has only a forum.
- Options in tables can't be quoted: `max_execution_time`, `home_symbol`, `maxTicksLimit`.
- An FAQ's question can be quoted as if it were the answer.

**Since then: it offers the page.** When it had no line, `/ask` used to say the site "doesn't say either". For 14 of these 19 that was false. Now it says it couldn't find one line, and links up to three pages, down to a search score of 0.3 because a link claims nothing. We searched again for six of the questions whose page was never opened: the right page is now among the links for four (Helix, mkdocs-material, Typer, Nushell), and DuckDB's links include a page that also has the answer. GORM's is still missing, because the search returns translations. These are questions we had already seen, so new ones may do worse. Nothing here makes it quote more lines.

**Next:** choose better among the ten pages the search already returns, for the quote itself. These 30 have now been seen, so that needs new questions.

One person marked them. [Every question, its line and both results](frozen-2026-12-30.json). Models tried: [ms-marco-MiniLM-L-6-v2 and all-MiniLM-L6-v2](https://www.npmjs.com/package/kontexta-reranker-model) and [EnergeticAI's Universal Sentence Encoder](https://www.npmjs.com/package/@energetic-ai/model-embeddings-en), all Apache-2.0.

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
