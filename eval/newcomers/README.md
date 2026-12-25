# What newcomers ask before they have a project

"Does CGPA matter?" "Which org is best for a MERN beginner?" "Is Drupal a good choice?" People arrive with these, and no repository can answer them. The home page used to search one library's README and say "It doesn't say."

The questions here are real: comments under GSoC and first-contribution videos, and forum titles, in the words people typed. Some are in Hindi written with Latin letters.

| Batch | Asked | Right | Right one offered | Wrong | Nothing |
|---|---:|---:|---:|---:|---:|
| Version 1, on questions it hadn't seen | 21 | 10 | – | 7 | 4 |
| Version 2, on questions it hadn't seen | 31 | 18 | – | 8 | 5 |
| **Now, on questions it hadn't seen** ([`unseen.json`](unseen.json)) | **16** | **7** | **6** | **1** | **2** |

The first version got 23 of 24 on the questions it was written from. That's why the others exist.

"Right one offered" means it wasn't sure and asked "Which of these is closest?", with the right question among at most three. It didn't answer for them.

It also has to keep out of the way: of 400 questions about repositories from the other evaluations, it takes 0. Of 7 unseen questions about something else (a thesis, a security job also called GSOC, a residence permit also called PR), it wrongly answered 1.

**Where the answers come from.** Dates, eligibility, limits and the AI rule are from Google's own pages, linked beside each answer. Projects come from Google's lists for 2024 to 2026, with the number of people from outside the team who got work merged in 60 days, counted on GitHub on 25 December 2026 ([`gather.py`](gather.py)). For 67 of 184 organisations there's no count, because they don't merge on GitHub or we couldn't tell where. It says so and never says "nobody".

**What it can't do.** 16 questions is a small exam, and one person labelled them. The counts will age. GitHub's "contributor" includes people who come back, so a high number means outsiders are welcome, not that they were all new.

```sh
cd web && npx tsx scripts/newcomers-eval.ts --misses   # every miss
cd web && npx tsx scripts/newcomers-eval.ts --check    # what CI runs
```
