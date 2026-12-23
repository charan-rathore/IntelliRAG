# Issue finder: is the issue free, and which file is it in?

## Free or already being fixed

On 23 December 2026 the finder ranked the recently active open issues of 16 projects (pytest, flask, httpx, requests, pandas, scikit-learn, matplotlib, typer, channels, kivy, urwid, kserve, recharts, scalar, svelte, vite). It suggested 72 issues as free to pick up. **30 of them already had an open pull request** that said it fixes them. One had ten.

The finder now reads open pull requests and drops those issues. On the same data, none of its 68 suggestions has a pull request that names it. That zero is by construction, so the number to keep is the 30: it is how often the old version sent someone to work that was already done.

Limits: up to 100 open pull requests per project were read, and a pull request that never names its issue can't be seen. The 30 were matched by text; each was checked one by one, and two are related work rather than a direct fix.

## The right file

170 bugs from SWE-bench Lite, where the real fix is known. The finder sees only the issue text and the list of file names, not the code.

| | Right file first | In top 3 | In top 5 |
|---|---|---|---|
| before | 14.7% | 21.8% | 25.9% |
| **now** | **24.1%** | **32.9%** | **35.3%** |

The rules were developed on SymPy's 77 bugs (35.1% to 40.3% first) and then run on these four projects. One later fix, for Windows paths, was made after seeing these numbers and moved one bug.

What changed: the deepest traceback frame comes first, modules named in the text (`django.db.models.query`) are looked up, import lines and packages count last, images and layout files are never suggested, and title words are no longer stemmed twice.

It is still wrong more often than right. [Search over the code itself](../github-issues/README.md) gets 45.3% first on the same bugs, so the next step is to use it here.
