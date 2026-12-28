#!/usr/bin/env python3
"""A benchmark for anything that claims to spot slop.

    python3 eval/slop/measure.py cache/     # needs the `gh` command line tool, signed in

Every rule gets two scores: how much of what maintainers labelled as slop or spam
it flags, and how much of what they merged. A rule that can't tell scores the same
twice. Add yours to RULES: it gets a pull request and returns True to flag it.

Only each person's first three pull requests in a project count, on both sides, so
regulars don't stand in for newcomers, and every project weighs the same. Prints
totals and nothing about anyone: the pull requests belong to real people.
"""
import collections, datetime, json, pathlib, re, subprocess, sys, time

REPOS = "scrapy/scrapy scrapinghub/dateparser louislam/uptime-kuma tauri-apps/tauri iv-org/invidious stackernews/stacker.news D4Vinci/Scrapling the-tcpdump-group/libpcap luau-lang/luau freqtrade/freqtrade jelmer/dulwich pypa/pip-tools falconry/falcon juice-shop/juice-shop".split()
LABELS = {"ai-slop", "slop", "ai slop", "ai spam", "ai-spam", "spam", "low-quality"}
WINDOWS = ["2025-09-01..2025-12-31", "2026-01-01..2026-03-31", "2026-04-01..2026-06-30", "2026-07-01..2026-09-30", "2026-10-01..2026-12-27"]
FEWEST = 10  # a project needs this many on each side to say anything about a rule

words = lambda p: len(re.findall(r"\w+", p["said"]))
RULES = {
    "tried before": lambda p: bool(p["earlier"]),
    "tried before, one still open": lambda p: any(q["shut"] is None or when(q["shut"]) > when(p["at"]) for q in p["earlier"]),
    "names no issue": lambda p: not p["issues"],
    "reported the bug themselves": lambda p: bool(p["reports"]) and all(i["who"] == p["who"] for i in p["reports"]),
    "description over 350 words": lambda p: words(p) > 350,
    "description under 20 words": lambda p: words(p) < 20,
    "has an em dash": lambda p: "\u2014" in p["said"],
    "has an emoji": lambda p: bool(re.search("[\U0001F300-\U0001FAFF\u2705\u274C\u26A0]", p["said"])),
    "three headings or more": lambda p: len(re.findall(r"^#+ ", p["said"], flags=re.M)) >= 3,
    "says an AI helped": lambda p: bool(re.search(r"(?i)generated (?:with|by) \[?(?:claude|codex|copilot|cursor|devin|chatgpt)|co-authored-by: (?:claude|cursor|copilot|codex)|\bAI[- ](?:assisted|generated)|\b(?:claude code|codex|copilot|chatgpt)\b", p["said"])),
}
ONLY_WITH_ISSUE = {"tried before", "tried before, one still open", "reported the bug themselves"}

def search(repo, kind, cache):
    kept = cache / f"{repo.replace('/', '_')}.{kind}.json"
    if kept.exists(): return json.loads(kept.read_text())
    out = []
    for w in WINDOWS:
        for page in range(1, 11):
            got = subprocess.run(["gh", "api", "-X", "GET", "search/issues", "-f", f"q=repo:{repo} is:{kind} created:{w}", "-f", "sort=created", "-f", "per_page=100", "-f", f"page={page}"], capture_output=True, text=True, check=True)
            items = json.loads(got.stdout)["items"]; time.sleep(2.2)  # thirty searches a minute
            out += [dict(n=p["number"], who=p["user"]["login"], bot=p["user"]["type"] == "Bot", at=p["created_at"], shut=p["closed_at"], merged=bool((p.get("pull_request") or {}).get("merged_at")), labels=[l["name"].lower() for l in p["labels"]], text=f"{p['title']}\n{p.get('body') or ''}") for p in items]
            if len(items) < 100: break
    kept.write_text(json.dumps(out)); return out

when = lambda s: datetime.datetime.fromisoformat(s.replace("Z", "+00:00"))

def newcomers(repo, cache):
    """(side, pull request) for each person's first three, with what was known when they opened it."""
    reports, seen, trying = {i["n"]: i for i in search(repo, "issue", cache)}, collections.Counter(), collections.defaultdict(list)
    closing = re.compile(r"(?i)\b(?:fix(?:e[sd])?|close[sd]?|resolve[sd]?)\b:?\s*(?:https://github\.com/" + re.escape(repo) + r"/issues/|#)(\d+)")
    for p in sorted(search(repo, "pr", cache), key=lambda p: p["at"]):
        p["said"] = re.sub(r"<!--.*?-->", "", p["text"], flags=re.S)
        p["issues"] = {int(n) for n in closing.findall(p["said"])}
        p["earlier"] = [q for i in p["issues"] for q in trying[i] if q["who"] != p["who"]]
        p["reports"] = [reports[i] for i in p["issues"] if i in reports]
        for i in p["issues"]: trying[i].append(p)
        if p["bot"]: continue
        seen[p["who"]] += 1
        if p["shut"] and p["issues"] and seen[p["who"]] <= 3: yield "next try", p
        side = "merged" if p["merged"] else "labelled" if p["shut"] and LABELS & set(p["labels"]) else None
        if side and seen[p["who"]] <= 3 and p["at"] >= "2026": yield side, p

if __name__ == "__main__":
    cache = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else "cache"); cache.mkdir(exist_ok=True)
    sides = {r: collections.defaultdict(list) for r in REPOS}
    for repo in REPOS:
        for side, p in newcomers(repo, cache): sides[repo][side].append(p)
    print(f"{sum(len(s['labelled']) for s in sides.values())} labelled, {sum(len(s['merged']) for s in sides.values())} merged\n")
    print(f"{'rule':32}{'labelled':>9}{'merged':>8}   agrees   projects")
    for name, rule in RULES.items():
        rates = []
        for s in sides.values():
            a, b = ([p for p in s[k] if p["issues"] or name not in ONLY_WITH_ISSUE] for k in ("labelled", "merged"))
            if min(len(a), len(b)) >= (5 if name in ONLY_WITH_ISSUE else FEWEST): rates.append([sum(map(rule, x)) / len(x) for x in (a, b)])
        x, y = (sum(r[i] for r in rates) / len(rates) for i in (0, 1))
        same_way = sum((r[0] > r[1]) == (x > y) and r[0] != r[1] for r in rates)
        print(f"{name:32}{100 * x:8.0f}%{100 * y:7.0f}%   {same_way} of {len(rates)}{'   (of those naming an issue)' if name in ONLY_WITH_ISSUE else ''}")

    print("\nA newcomer's chance of being merged, by how many other people had tried the issue and been closed")
    failed = lambda p: len({q["who"] for q in p["earlier"] if q["shut"] and not q["merged"] and q["shut"] <= p["at"]})
    chance = lambda tries: sum(p["merged"] for p in tries) / len(tries)
    both = [(chance(fresh), chance(tried)) for s in sides.values() for fresh, tried in [([p for p in s["next try"] if not failed(p)], [p for p in s["next try"] if failed(p)])] if min(len(fresh), len(tried)) >= 5]
    print(f"nobody {100 * sum(a for a, _ in both) / len(both):.0f}%, somebody {100 * sum(b for _, b in both) / len(both):.0f}%, lower in {sum(b < a for a, b in both)} of {len(both)} projects")
    for name, some in (("nobody", lambda n: n == 0), ("one person", lambda n: n == 1), ("two or more", lambda n: n > 1)):
        tries = [p for s in sides.values() for p in s["next try"] if some(failed(p))]
        print(f"  {name:12}{sum(p['merged'] for p in tries):4} of {len(tries):4} = {100 * chance(tries):.0f}%")
