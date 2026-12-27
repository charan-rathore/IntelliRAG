#!/usr/bin/env python3
"""What do pull requests that maintainers label as slop have in common?

    python3 eval/slop/measure.py cache/     # needs the `gh` command line tool, signed in

Compares closed pull requests carrying a slop or spam label with merged ones from
the same repositories. Only each person's first three in a repository count, on
both sides, so regulars don't stand in for newcomers. Prints totals and nothing
about anyone: the pull requests belong to real people.
"""
import collections, datetime, json, pathlib, re, subprocess, sys, time

REPOS = "scrapy/scrapy scrapinghub/dateparser louislam/uptime-kuma tauri-apps/tauri iv-org/invidious stackernews/stacker.news D4Vinci/Scrapling the-tcpdump-group/libpcap luau-lang/luau freqtrade/freqtrade jelmer/dulwich pypa/pip-tools falconry/falcon juice-shop/juice-shop".split()
LABELS = {"ai-slop", "slop", "ai slop", "ai spam", "ai-spam", "spam", "low-quality"}
WINDOWS = ["2025-09-01..2025-12-31", "2026-01-01..2026-03-31", "2026-04-01..2026-06-30", "2026-07-01..2026-09-30", "2026-10-01..2026-12-27"]
cache = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else "cache"); cache.mkdir(exist_ok=True)

def pulls(repo):
    kept = cache / f"{repo.replace('/', '_')}.json"
    if kept.exists(): return json.loads(kept.read_text())
    out = []
    for w in WINDOWS:
        for page in range(1, 11):
            got = subprocess.run(["gh", "api", "-X", "GET", "search/issues", "-f", f"q=repo:{repo} is:pr created:{w}", "-f", "sort=created", "-f", "per_page=100", "-f", f"page={page}"], capture_output=True, text=True, check=True)
            items = json.loads(got.stdout)["items"]; time.sleep(2.2)  # thirty searches a minute
            out += [dict(n=p["number"], who=p["user"]["login"], bot=p["user"]["type"] == "Bot", at=p["created_at"], shut=p["closed_at"], merged=bool((p.get("pull_request") or {}).get("merged_at")), labels=[l["name"].lower() for l in p["labels"]], text=f"{p['title']}\n{p.get('body') or ''}") for p in items]
            if len(items) < 100: break
    kept.write_text(json.dumps(out)); return out

def issues(p, repo):
    said = re.sub(r"<!--.*?-->", "", p["text"], flags=re.S)
    return {int(n) for n in re.findall(r"(?i)\b(?:fix(?:e[sd])?|close[sd]?|resolve[sd]?)\b:?\s*(?:https://github\.com/" + re.escape(repo) + r"/issues/|#)(\d+)", said)}

total, by_repo = collections.defaultdict(collections.Counter), collections.defaultdict(lambda: collections.defaultdict(collections.Counter))
when = lambda s: datetime.datetime.fromisoformat(s.replace("Z", "+00:00"))
for repo in REPOS:
    seen, trying = collections.Counter(), collections.defaultdict(list)
    for p in sorted(pulls(repo), key=lambda p: p["at"]):
        mine, earlier = issues(p, repo), []
        for i in mine: earlier += [q for q in trying[i] if q["who"] != p["who"]]; trying[i].append(p)
        if p["bot"]: continue
        seen[p["who"]] += 1
        side = "merged" if p["merged"] else "labelled" if p["shut"] and LABELS & set(p["labels"]) else None
        if not side or seen[p["who"]] > 3 or p["at"] < "2026": continue
        for c in (total[side], by_repo[repo][side]):
            c["all"] += 1; c["names an issue"] += bool(mine); c["tried before"] += bool(earlier)
            c["one still open"] += any(q["shut"] is None or when(q["shut"]) > when(p["at"]) for q in earlier)
share = lambda c, k: f"{c[k]} of {c['names an issue']} ({100 * c[k] / max(1, c['names an issue']):.0f}%)"
for side, c in total.items(): print(f"{side}: {c['all']} pull requests, {c['names an issue']} name an issue ({100 * c['names an issue'] / c['all']:.0f}%); tried before {share(c, 'tried before')}; one still open {share(c, 'one still open')}")
enough = [(r, a) for r, a in by_repo.items() if min(a[s]["names an issue"] for s in ("labelled", "merged")) >= 5]
print(f"tried before is more common among the labelled in {sum(a['labelled']['tried before'] / a['labelled']['names an issue'] > a['merged']['tried before'] / a['merged']['names an issue'] for _, a in enough)} of {len(enough)} repositories with five or more on each side")
