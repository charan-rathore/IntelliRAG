# Prove the test

Three questions a reviewer has to answer by hand, answered on every pull request.

1. **Has this issue been tried before?** The earlier pull requests for it, and how each one ended.
2. **Do the new tests fail without the change?** It puts the old code back, runs the new tests, and says which ones still pass. Those would have passed before the bug was fixed.
3. **Which file should I read first?** The code that has needed the most fixes before. In 13 projects, the file that went on to need a fix came first 63% of the time this way, and 47% of the time in the usual order by name ([how we measured](../../eval/review-order/README.md)).

```yaml
# .github/workflows/prove.yml
name: Prove the test
on: pull_request
permissions: { contents: read, issues: read, pull-requests: read }
jobs:
  prove:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
        with: { fetch-depth: 0, ref: '${{ github.event.pull_request.head.sha }}', persist-credentials: false }
      - run: pip install -e . pytest          # however your project is set up
      - uses: charan-rathore/IntelliRAG/integrations/prove@main
        with: { run: 'pytest {tests}' }       # go test, npx vitest run, cargo test, ...
```

The answer goes in the job's summary. It doesn't comment, label, close or fail anything unless you set `strict: true`.

Use `on: pull_request`, never `pull_request_target`. It runs the pull request's code, and `pull_request` is the event that gives code from a fork no secrets.

On your own machine, before you open one: `node prove.mjs --base origin/main --run "pytest {tests}"`.

## Found a bug, don't want to argue about a fix

Plenty of real bugs go unreported because the person who found one with an AI expects the fix to be called slop. So leave the fix out. Commit only a test that fails, and run the same command:

```text
### These tests fail on the code as it is

There's no fix here, only a way to see the problem:

- `tests/test_remediation_and_completeness.py`
...
SUBFAILED(target='payment-adapter:1.4 (alpine 3.22.8)') - AssertionError: False is not true
```

Paste that in an issue with the test, and say how you met the bug. That was [a real one](https://github.com/OWASP/DockSec/pull/412): an Alpine image got `apt-get` advice because "adapter" contains "apt".

A failing test shows what the code does. Whether it should do something else is for the maintainer to say.

## Stop it at the source

Maintainers report that coding agents mostly follow a project's rules when they're written down plainly. This goes in your `AGENTS.md` or `CONTRIBUTING.md`:

```markdown
Before you open a pull request:
1. Search closed pull requests for the issue number, not just open ones: `gh pr list --state all --search "<number>"`.
   If someone tried before, say what's different this time.
2. Say how you hit the problem and what you were building. If you found it by reading the code, say that.
3. For a bug fix, add a test that fails without the fix.
```

## What it won't do

- **Say whether AI wrote it.** Nothing we measured could tell, and the usual signs point at honest newcomers just as often ([the numbers](../../eval/slop/README.md)).
- **Look at who opened it.** Not their account, their history or their country.
- **Say a change is good.** A test that fails first shows the bug was there. A refactor's tests should pass both times.

- **Know that a fake is right.** One of our own fixes passed every check here, for a bug that doesn't exist: the test's fake file server refused folders, and the real one accepts them. So when a change's tests bring their own stand-in, it now says so and names it. That came up in 14 of 634 past changes in three projects.

## How it did on our own work

The last 70 changes merged here:

| | |
| --- | --- |
| Every test failed without the change | 46 |
| Some tests passed without it | 2 |
| Code changed and no test came | 10 |
| Only tests or docs changed | 6 |
| Couldn't tell: the old tests no longer run, or ran out of time | 6 |

Two of our own changes had tests that proved nothing about them. We hadn't noticed.
