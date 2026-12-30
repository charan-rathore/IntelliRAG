# Pages first, then lines

**The question.** When a project has hundreds of docs, does choosing whole pages before choosing a line find the page that answers more often?

**Why ask.** Until now a visit read the first 100 docs, picked before anyone had asked anything, and searched all of their lines at once. The pages people needed were often never opened: Django's guide to queries, Celery's guide to tasks.

**The questions.** The most upvoted Stack Overflow questions with an accepted answer that links to a page of the project's own docs. The linked page is the right one. Nobody here wrote a question or chose an answer.

**The change.** Read up to 400 docs. Rank whole pages by the question's words (BM25, with a word in the page's name or a heading counted again), then look for the line in the best 4.

## Chosen on these, so they prove nothing

81 questions: Django 35, Electron 18, Celery 17, Jest 7, ESLint 4.

| | Before | After |
| --- | ---: | ---: |
| The answer quotes the right page | 4 | 24 |
| The right page is quoted or listed under "Also look at" | 8 | 41 |

On the 77 older questions, where the right *line* is known, before and after are the same to within one: right line 20 and 21, wrongly answered when the docs don't cover it 4 and 4.

## The sealed test

68 questions nobody has looked at: SQLAlchemy 21, FastAPI 20, TypeORM 15, Jekyll 9, scikit-learn 3.

**The rule, written and pushed before running it once:** keep the change if the right page is quoted for at least 8 more questions than before. Otherwise take it out.

**Result, 30 December 2026: not kept.** The right page was quoted for 13 questions before and 13 after. In these projects it was usually among the first 100 docs already, and choosing pages first swapped some right answers for others. (A first run counted only FastAPI's 20 questions, because the other projects' docs weren't on the machine. This is all 68.)

# Second try: read more, and list the pages

**The change.** Read up to 400 docs, and search their lines exactly as before. Use the page ranking only to add three pages to "Also look at", beside the answer.

On the 149 questions above, which this was built on, the right page is quoted for 36 instead of 17, and quoted or listed for 71 instead of 26.

**The sealed test.** 100 new questions, gathered the same way and not looked at: Playwright 31, Next.js 26, Django 24 (none used above), Mongoose 16, pandas 3.

**The rule, written and pushed before running it:** keep the change if the right page is quoted or listed for at least 15 more questions, and quoted for no fewer.

