# Issue finder: is the issue free, and which file is it in?

## Free or already being fixed

On 23 December 2026 the finder ranked the recently active open issues of 16 projects (pytest, flask, httpx, requests, pandas, scikit-learn, matplotlib, typer, channels, kivy, urwid, kserve, recharts, scalar, svelte, vite). It suggested 72 issues as free to pick up. **30 of them already had an open pull request** that said it fixes them. One had ten.

The finder now reads open pull requests and drops those issues. On the same data, none of its 68 suggestions has a pull request that names it. That zero is by construction, so the number to keep is the 30: it is how often the old version sent someone to work that was already done.

Limits: up to 100 open pull requests per project were read, and a pull request that never names its issue can't be seen. The 30 were matched by text; each was checked one by one, and two are related work rather than a direct fix.

## The right file

170 bugs from SWE-bench Lite, where the real fix is known. The finder sees the issue text and the project's code at one commit, before any of the fixes. Test files are left out.

| | Right file first | In top 3 | In top 5 |
|---|---|---|---|
| at first | 14.7% | 21.8% | 25.9% |
| better use of names | 24.1% | 32.9% | 35.3% |
| **now, reading the code** | **40.0%** | **54.1%** | **56.5%** |

Both steps were developed on SymPy's 77 bugs and then run on these four projects (django, pytest, scikit-learn, sphinx). One fix to the first step, for Windows paths, came after seeing these numbers and moved one bug. No project got worse; pytest's first place stayed at 5 of 17.

**Better use of names.** The deepest traceback frame comes first, modules named in the text (`django.db.models.query`) are looked up, import lines and packages count last, images and layout files are never suggested, and title words are no longer stemmed twice.

**Reading the code.** The project's source archive is read once as it downloads, to learn which file defines which name. A file that defines a class or function the report mentions moves up. On 23 December 2026, kivy, django, scikit-learn and svelte each took under two seconds. Very large projects, such as vscode, go over the size or time limit; the finder then uses names only and says so.

It is still wrong first more often than right. For comparison, [the main search](../github-issues/README.md) gets 45.3% first on the same bugs with full text ranking.

`right-file.mts` runs this, with the issue data from the main search's README and one `git ls-files` list per project in `/tmp/swe/<name>.files`.
