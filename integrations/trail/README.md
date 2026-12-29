# git trail

Git keeps where you ended up. This keeps how you got there.

```sh
mkdir -p ~/.local/bin && curl -fsSLo ~/.local/bin/git-trail \
  https://raw.githubusercontent.com/charan-rathore/IntelliRAG/main/integrations/trail/git-trail
chmod +x ~/.local/bin/git-trail
git trail help
```

One file, no dependencies. It needs git and Node 18 or newer. `~/.local/bin` has to be on your PATH.

```sh
git trail start 1234 "the last number is never added"   # your guess, before you touch anything
git trail run pytest tests/test_sum.py                  # runs it, and keeps the result with your files as they are
git trail think "the loop stops one short"              # what you know now
git trail undo 2                                        # your files as they were at step 2, committed or not
git trail green                                         # the lines that turned a failing test into a passing one
git trail smallest                                      # which of your changes the test doesn't need
git trail share                                         # a short account for a mentor or a pull request
```

[See a real bug worked through with it](https://intellirag-live-own-track.vercel.app/trail).

## What it tells you that git can't

- **"It fails in the same way as at step 2."** Your last change didn't reach the cause. Better to know now than after building a second fix on top.
- **The lines that fixed it.** It compares your files at the last failure with your files at the pass, and leaves out whatever you tried and undid.
- **What the test doesn't need.** It takes each change out, runs the test, and puts the change back.

## For mentors

A merged pull request no longer shows who understood it. [Mentors in a study written with Google's GSoC staff](https://arxiv.org/abs/2610.38167) said the same, and that they rely more on how someone's work develops and on talking it through. `share` gives you both a path and questions about it: what changed your mind, why this line fixes it, what the failed attempt told you. Each question comes from a step on the trail. No model writes them.

It isn't proof. Someone could stage a trail. Ask the questions and listen to the answers.

## How it's stored

Each step is an ordinary commit on `refs/trail/<branch>`, with your files and one line of JSON.

- Your branch, index and history aren't touched, and the tool never uses the network.
- `git push` doesn't send it. `git push --mirror` sends every ref, this one too.
- Files git ignores are left out, and undo doesn't touch them. **A secret in a file that git doesn't ignore is kept**, as it would be if you committed it.
- `git trail forget --yes` removes it.

## Limits

- `smallest` works on whole places in a file. If one line holds two changes, it can't tell them apart. It leaves test and docs files alone, and stops at 25 places.
- A test that sometimes fails by itself will mislead `green` and `smallest`.
- `run` needs a command, not a shell line. For pipes, use `git trail run sh -c "..."`.

## What exists already

[dura](https://github.com/tkellogg/dura) saves your work in the background, [GitButler](https://docs.gitbutler.com/features/timeline) and Jujutsu can undo any operation, and [Entire](https://entire.com/) keeps an AI agent's session beside the commit. We didn't find one that ties each snapshot to a test result and turns the path into something a learner and a mentor can both use. If you know one, open an issue and we'll link it.

Tests: `node --test integrations/trail/git-trail.test.mjs`
