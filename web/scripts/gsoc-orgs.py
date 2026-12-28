"""Writes src/lib/start/orgs.json: the organisations in Summer of Code 2026,
how many of the last three years each took part, and, for the ones whose code is
on GitHub, how many people from outside the team got work merged lately. A repository that
merged nothing at all in that time has no count: some projects only keep a copy
on GitHub, and "nobody" would be untrue of them.

Input: the three public lists from summerofcode.withgoogle.com/api/archive, and
the counts from GitHub search, both gathered by eval/newcomers/gather.py.
"""
import json, sys
rows = []
for o in json.load(open(sys.argv[1])):
    best = max(o["repos"], key=lambda r: (r["people"], r["merged"] or 0), default=None)
    rows.append({"name": o["name"], "slug": o["slug"], "about": o["about"].strip(), "tech": [t.lower() for t in o["tech"]], "topics": sorted({t.lower() for t in o["topics"] + o["cats"]}), "years": o["years"], "ideas": o["ideas"],
                 **({"repo": best["repo"], "lang": best["lang"], **({"people": best["people"]} if best["merged"] else {})} if best else {})})
json.dump(rows, open("src/lib/start/orgs.json", "w"), ensure_ascii=False, separators=(",", ":"))
print(len(rows), "organisations,", sum("people" in r for r in rows), "whose merges could be counted")
