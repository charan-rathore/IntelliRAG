# Issue finder: is the issue free, and which file is it in?

## Free or already being fixed

On 23 December 2026 the finder ranked the recently active open issues of 16 projects (pytest, flask, httpx, requests, pandas, scikit-learn, matplotlib, typer, channels, kivy, urwid, kserve, recharts, scalar, svelte, vite). It suggested 72 issues as free to pick up. **30 of them already had an open pull request** that said it fixes them. One had ten.

The finder now reads open pull requests and drops those issues. On the same data, none of its 68 suggestions has a pull request that names it. That zero is by construction, so the number to keep is the 30: it is how often the old version sent someone to work that was already done.

Limits: up to 100 open pull requests per project were read, and a pull request that never names its issue can't be seen. The 30 were matched by text; each was checked one by one, and two are related work rather than a direct fix.

## Who is already on it, from the comments

On 1 January 2027 a real reader's issue came back as free while somebody in its thread had offered to do the work. They wrote "I'd be willing to investigate and prototype a solution", and the finder only knew "work on", "take" and the like. We read the newest comments on 12 projects, 591 of them on issues: the old wording found 119 people asking for the work, and the new one finds 33 more. We read all 33 to see they were real; a few only offer a follow-up. How many it still misses isn't known. An offer in the report itself still counts as a hint only, since forms ask everyone.

The same issue had a merged pull request that did part of it. The finder now says so, because it's the best sign that a small piece is welcome.

The same night the finder called [fsspec #775](https://github.com/fsspec/filesystem_spec/issues/775) free. It's fixed, and somebody who isn't a maintainer had shown it in the thread. Only maintainers were believed. Now anybody who says it's gone in a named version, commit or main is quoted, with the advice to run it first. It moves the issue down and doesn't rule it out. This is rare: in 224 fresh comments on 8 projects, one said it that way.

## Bug, request or question

The finder used to call an issue a bug if a word like "regression" was anywhere in its title, and gave every issue the same plan: reproduce it, then write a failing test. On urwid, it told people to reproduce a feature request. It now reads the title's own tag first (`[Feature]`, `DOC:`), then the labels, then the words. On 779 open issues from the projects above, that changed the answer for 8, and going by their titles, all 8 are now right: 3 requests or docs issues were no longer bugs, one was labelled an enhancement, and 4 crashes were bugs it had missed. Requests now say to ask first, and docs issues get a docs plan.

**Rules that turn a pull request away.** On 1 January 2027 the finder found no such rule in Jaeger or Vitess, and both have one. Jaeger wants the linked issue to carry `help wanted`, and says so in `CONTRIBUTING_GUIDELINES.md`, which wasn't read. That day GitHub's search found 76 open Jaeger pull requests labelled `unapproved-issue`, and 85 closed without a merge. Vitess closes pull requests from anyone a maintainer hasn't vouched for. Both are now read, quoted with the line, and Jaeger's issues without the label are no longer offered as free. On 37 other contributing guides, nothing changed.

## The right file

170 bugs from SWE-bench Lite, where the real fix is known. The finder sees the issue text and the project's code at one commit, before any of the fixes. Test files are left out.

| | Right file first | In top 3 | In top 5 |
|---|---|---|---|
| at first | 14.7% | 21.8% | 25.9% |
| better use of names | 24.1% | 32.9% | 35.3% |
| **now, reading the code** | **40.0%** | **54.7%** | **56.5%** |

Both steps were developed on SymPy's 77 bugs and then run on these four projects (django, pytest, scikit-learn, sphinx). One fix to the first step, for Windows paths, came after seeing these numbers and moved one bug. No project got worse; pytest's first place stayed at 5 of 17.

**Better use of names.** The deepest traceback frame comes first, modules named in the text (`django.db.models.query`) are looked up, import lines and packages count last, images and layout files are never suggested, and title words are no longer stemmed twice.

**Reading the code.** The project's source archive is read once as it downloads, to learn which file defines which name. A file that defines a class or function the report mentions moves up. On 23 December 2026, kivy, django, scikit-learn and svelte each took under two seconds. Very large projects, such as vscode, go over the size or time limit; the finder then uses names only and says so.

**Ordinary words.** On 25 December 2026 the live finder sent someone to pytest's `_py/path.py` because a traceback used the words `file` and `basename`. Plain lowercase words now count only in the title or set as code. That left first place at 68 of 170 (one Django bug lost, one Sphinx bug gained) and moved one more bug into the top three.

**What a form adds.** On 30 December 2026, 18 of 24 open Vite issues were given `CONTRIBUTING.md` as a file to open, and for 12 it came first, because Vite's form makes everyone tick "Read the Contributing Guidelines". Ticked boxes no longer name a file, those pages are only offered for docs issues, and `index.html` no longer points at `html.ts`. Now it's none of 24. First place on the 170 bugs is unchanged, project by project.

It is still wrong first more often than right. For comparison, [the main search](../github-issues/README.md) gets 45.3% first on the same bugs with full text ranking.

`right-file.mts` runs this, with the issue data from the main search's README and one `git ls-files` list per project in `/tmp/swe/<name>.files`.
