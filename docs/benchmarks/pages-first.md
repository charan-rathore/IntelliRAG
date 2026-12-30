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

