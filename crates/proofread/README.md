# proofread

Marks an answer about a repository the way a teacher would: ticked where the repository agrees, crossed where it doesn't.

```console
$ pbpaste | proofread --repo uv
✓    3  PubGrubPriorities                   crates/uv-resolver/src/pubgrub/priority.rs:29
✓    5  ForkState                           crates/uv-resolver/src/resolver/mod.rs:3060
✗    7  do_safe_lock()                      nowhere in this repo
✗    9  crates/uv/tests/it/lock.rs          nowhere in this repo. Closest: crates/uv-lock-operations/src/lock.rs

19 claims checked against 1937 files: 13 found, 5 nowhere, 1 can't tell
```

Assistants describe the repository they were trained on, not the one you have. The layout changed in March and the answer is from January, in the same confident voice as the parts that are right. No second model can settle that, but the files can.

## What it checks

| In the answer | Ticked when |
| --- | --- |
| `src/queue.ts`, `core.py:120`, `docs/` | the file is there, and has that many lines |
| `readRepo()`, `Queue.add`, `MAX_FILES` | something in the code has that name |
| "`solve()` in `resolver.rs`" | that file has that name; otherwise it says which one does |
| `npm run build`, `make test` | the project defines it |
| `--dry-run` | the code or docs know the option |
| "The docs say:" and a quoted paragraph | the docs say it, word for word |

A cross means *nowhere in this repository*. It doesn't mean wrong: a name can belong to a library. Reasoning, advice and anything not written as code go unmarked, so a clean sheet isn't proof the answer is good.

## How often it's wrong

Eleven real projects, 28,000 files, with `git grep` as the referee:

| Exam | Result |
| --- | --- |
| Marks on the projects' own guides and on ten answers an AI wrote from memory | 415 of 417 agree with git |
| True claims, corrupted on purpose | 287 of 287 caught |

The two disagreements are words that appear only in the document being checked, which doesn't count as evidence for itself. The ten answers are in [`eval/from-memory`](eval/from-memory). Claude Opus 5.6 wrote them without looking. A few names in them were planted to be wrong; most of the wrong paths and functions are its honest mistakes. `python3 eval/run.py <checkouts>` repeats all of it.

## Use it

```sh
cargo install --git https://github.com/charan-rathore/IntelliRAG proofread
proofread answer.md --repo ../some-project
proofread README.md AGENTS.md      # exits 1 if something is gone, so it can guard docs in CI
proofread answer.md --json         # every mark, with its exact place in the answer
```

## Adding a check

A check is one file in [`src/rules`](src/rules) with two methods. `read` recognises a claim and names the words it wants found. `judge` decides, once every file has been scanned. All rules share a single pass over the repository, so another rule costs almost nothing.

Files come through a second trait, `Source`: a folder or memory today.

**Why Rust.** Not speed. The same scan in Node takes 0.20 s on Svelte's 10,870 files, and this takes 0.18 s. It's Rust because it has to run in projects that aren't JavaScript: one 2 MB file in a Python or Go repository's CI, instead of a 118 MB runtime. The rest of IntelliRAG stays in TypeScript, where [we measured](../../eval/README.md#what-a-question-costs) that Rust wouldn't pay either.
