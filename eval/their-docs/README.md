# When the repo doesn't say, does the project's website?

Express, React, Redis and many others keep their docs on a website, so the files in the repo can't answer. `/ask` now offers to read that site: Tavily finds the page, Firecrawl reads it, and the line is quoted from it. No model writes anything.

**The test.** 27 questions about well-known projects: 20 their site answers, 7 it doesn't ("Does it work with COBOL?"). Each result was read by hand on 29 December 2026.

| | Count |
| --- | ---: |
| Right line, with the example where the page has one | 14 of 20 |
| Right page, but the line alone isn't enough | 5 of 20 |
| Missed: said no, though the docs cover it | 1 of 20 |
| Said no when the site has no answer | 7 of 7 |

**What it shows**

- The search's score separates the two groups: every page we quoted scored 0.70 or more, and nothing scored over 0.50 on the seven. We read only pages above 0.60.
- The miss is Postgres, "How do I back up only one table?". The best page offered was for version 9.4 and about another tool, and quoting it would have said it can't be done. A no is better than that.
- Asking for ten results matters. With three, Express gave only pages in other languages and Hugo only its forum.
- Quoting with our own search, without Tavily's passages, picked the wrong line on several of these. Now Tavily says which passage is about the question, and only words found on the page are shown.

**What it can't tell you**

- The cut at 0.60 was chosen on these same 27 questions, and so was the way a line is picked. New questions will do worse.
- One person marked the results. "Right line" means a reader could act on it.
- When a site keeps docs only for an old version, that's what gets quoted. The page says which version.

[Every question and where its line came from](2026-12-29.json). The pages' text isn't copied here.
