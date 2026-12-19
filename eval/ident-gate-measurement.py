"""What each candidate rule for evidence.ts's camelCase identifier gate accepts
or newly refuses, on the bundled seed corpus and on a realistic imported corpus.

Rules:
  loose (today)  strip every non-alphanumeric from the passage, substring-match
  option 1       name appears inside a backtick span or fenced block
  option 2       name appears with its exact casing and word boundaries
  option 3       loose match AND (name followed by "(" or in a fenced block)
  option 2b      option 2, or the name's camelCase segments as consecutive
                 whole words in any casing

Run from the IntelliRAG repo root:  python3 ident-gate-measurement.py
"""
import glob
import json
import re

IDENT = re.compile(r'\b[a-z][a-z0-9]*[A-Z][A-Za-z0-9]*\b')
strip = lambda s: re.sub(r'[^a-z0-9]', '', s.lower())


def segments(name):
    parts = re.findall(r'[A-Z]+(?![a-z])|[A-Z]?[a-z0-9]+', name)
    return [p.lower() for p in parts] or [name.lower()]


def code_spans(body):
    return re.findall(r'`([^`\n]+)`', body) + re.findall(r'```[a-z]*\n([\s\S]*?)```', body)


def fences(body):
    return re.findall(r'```[a-z]*\n([\s\S]*?)```', body)


def rules(name, body):
    loose = strip(name) in strip(body)
    code = any(name in s for s in code_spans(body))
    exact = re.search(r'(^|[^A-Za-z0-9_])' + re.escape(name) + r'([^A-Za-z0-9_]|$)', body) is not None
    signal = loose and (
        re.search(re.escape(name) + r'\s*\(', body) is not None or any(name in f for f in fences(body))
    )
    segs = segments(name)
    seg_match = len(segs) > 1 and re.search(
        r'(?<![A-Za-z0-9])' + r'[^A-Za-z0-9]+'.join(re.escape(s) for s in segs) + r'(?![A-Za-z0-9])',
        body, re.I,
    ) is not None
    return {"loose": loose, "option 1": code, "option 2": exact, "option 3": signal, "option 2b": exact or seg_match}


def questions():
    qs = []
    for f in ("eval/learning/paraphrases.json", "eval/repo-support/dataset.json"):
        d = json.load(open(f))
        for c in d.get("cases", []):
            if isinstance(c, str):
                qs.append(c)
            elif c.get("question") or c.get("q"):
                qs.append(c.get("question") or c.get("q"))
    d = json.load(open("eval/conversations/dataset.json"))
    for c in d.get("conversations", []):
        for t in c.get("turns", []):
            if isinstance(t, dict) and t.get("q"):
                qs.append(t["q"])
    ts = open("web/src/lib/rag/eval-data.ts").read()
    qs += re.findall(r'question:\s*"([^"]+)"', ts)
    corpus_ts = open("web/src/lib/rag/corpus.ts").read()
    qs += re.findall(r'^\s*"([^"]+\?)",?$', corpus_ts, re.M)
    return list(dict.fromkeys(qs))


def main():
    qs = questions()
    named = [q for q in qs if IDENT.findall(q)]
    ids = sorted({i for q in qs for i in IDENT.findall(q)})
    print(f"questions {len(qs)} | naming an identifier {len(named)} | distinct names {len(ids)}: {ids}")

    corpus_ts = open("web/src/lib/rag/corpus.ts").read()
    seed = re.findall(r'body:\s*`([\s\S]*?)`,\n  \},', corpus_ts)
    files = sorted(glob.glob("web/src/lib/rag/*.ts"))[:120]
    repo = [open(f, encoding="utf-8", errors="ignore").read() for f in files]

    for label, docs in (("seed corpus", seed), ("repo sources", repo)):
        accepted = {k: 0 for k in ("loose", "option 1", "option 2", "option 3", "option 2b")}
        refused = {k: 0 for k in ("option 1", "option 2", "option 3", "option 2b")}
        for name in ids:
            for body in docs:
                r = rules(name, body)
                if not r["loose"]:
                    continue
                for k in accepted:
                    if r[k]:
                        accepted[k] += 1
                for k in refused:
                    if not r[k]:
                        refused[k] += 1
        print(f"\n[{label}] {len(docs)} documents")
        print(f"  loose accepts {accepted['loose']} pairs")
        for k in ("option 1", "option 2", "option 3", "option 2b"):
            print(f"  {k}: accepts {accepted[k]}, newly refuses {refused[k]}")


if __name__ == "__main__":
    main()
