#!/usr/bin/env python3
"""How often is a mark wrong? Three exams over real repositories.

    python3 eval/run.py <folder of checkouts named owner_repo>

1. Projects' own guides. Maintained docs are nearly always right, so a cross
   there is nearly always a false alarm.
2. Answers an AI wrote from memory (eval/from-memory), refereed by `git grep`.
3. The true claims from both, each corrupted. A tick there is a miss.
"""
import json, pathlib, random, re, subprocess, sys, tempfile, time

HERE = pathlib.Path(__file__).parent
TOOL = HERE.parent / "target/release/proofread"
GUIDES = ["README.md", "CONTRIBUTING.md", ".github/CONTRIBUTING.md", "docs/contributing.md", "docs/development.md", "AGENTS.md", "CLAUDE.md"]
root = pathlib.Path(sys.argv[1])
random.seed(7)


def mark(files, repo):
    out = subprocess.run([TOOL, *files, "--repo", repo, "--json"], capture_output=True, text=True)
    if out.returncode == 2: sys.exit(out.stderr)
    return [m for r in json.loads(out.stdout) for m in r["report"]["marks"]]


def referee(repo, claim):
    """Is the last word of a name, or the path, really in the repository? Asked of git, not of us."""
    if claim["rule"] == "path":
        tail = re.split(r"[:#]", claim["text"])[0].removeprefix("./").rstrip("/")
        files = subprocess.run(["git", "-C", repo, "ls-files"], capture_output=True, text=True).stdout.splitlines()
        return any(f == tail or f.endswith("/" + tail) or f.startswith(tail + "/") or f"/{tail}/" in f for f in files)
    word = re.split(r"::|[.#]", re.sub(r"\(.*|<.*|[!?]$", "", claim["text"]).strip("@&*"))[-1]
    return subprocess.run(["git", "-C", repo, "grep", "-qwF", "--", word]).returncode == 0


def corrupt(claim):
    """The kind of slip a memory makes: a word swapped or dropped, a file next door."""
    text = claim["text"]
    if claim["rule"] == "path":
        stem = re.search(r"([\w-]+)(\.\w+)?/?$", text)
        return stem and text[: stem.start(1)] + random.choice(["core_", "new_", "base_"]) + stem[1] + "_impl" + (stem[2] or "")
    word = re.split(r"::|[.#]", re.sub(r"\(.*", "", text))[-1]
    parts = [p for p in re.split(r"(_|(?<=[a-z])(?=[A-Z]))", word) if p]
    if len(word) < 6: return None
    swap = random.choice(["Resolve", "Handle", "Prepare"]) if word[:1].isupper() or "_" not in word else random.choice(["resolve", "handle", "prepare"])
    made = (parts[0] + "_" + swap + "_" + "_".join(p for p in parts[1:] if p != "_")) if "_" in word else parts[0] + swap + "".join(parts[1:])
    return text.replace(word, made.strip("_"))


tally = {"guides": [0, 0, 0], "memory": [0, 0, 0], "wrong": [], "caught": 0, "slipped": [], "ms": [], "files": 0}
for repo in sorted(p for p in root.iterdir() if p.is_dir()):
    guides, answer = [repo / g for g in GUIDES if (repo / g).is_file()], HERE / f"from-memory/{repo.name}.md"
    true = []
    for exam, files in (("guides", guides), ("memory", [answer] if answer.exists() else [])):
        if not files: continue
        start = time.perf_counter(); marks = mark(files, repo); tally["ms"].append((round((time.perf_counter() - start) * 1000), repo.name))
        for m in marks:
            v = m["verdict"]
            tally[exam][0 if v in ("found", "elsewhere") else 1 if v == "missing" else 2] += 1
            if v == "unsure" or m["rule"] not in ("name", "path"): continue
            real = referee(repo, m)
            if real != (v in ("found", "elsewhere")) and "ends at line" not in str(m.get("closest")): tally["wrong"].append(f"{repo.name}: {m['text']} marked {v}")
            if v == "found": true.append(m)
    fakes = [f for m in random.sample(true, min(40, len(true))) if (f := corrupt(m)) and not referee(repo, {**m, "text": f})]
    with tempfile.NamedTemporaryFile("w", suffix=".md") as t:
        t.write("\n\n".join(f"See `{f}`." for f in fakes)); t.flush()
        for m in mark([t.name], repo): tally["caught"] += m["verdict"] != "found"; tally["slipped"] += [m["text"]] if m["verdict"] == "found" else []

for exam in ("guides", "memory"): print(f"{exam:7} ticked {tally[exam][0]:4}  crossed {tally[exam][1]:3}  can't tell {tally[exam][2]:3}")
total = sum(sum(tally[e][:2]) for e in ("guides", "memory"))
print(f"referee disagrees with {len(tally['wrong'])} of {total} marks", *tally["wrong"], sep="\n  ")
print(f"corrupted claims caught {tally['caught']} of {tally['caught'] + len(tally['slipped'])}", *tally["slipped"], sep="\n  ")
print("slowest", *(f"{ms} ms {name}" for ms, name in sorted(tally["ms"], reverse=True)[:3]), sep="\n  ")
