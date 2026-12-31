# Is the second look worth reading?

`check_changes` can ask a decision model about four things a maintainer stops at: a comment that repeats its code, an error that gets swallowed, an edit the description doesn't cover, and the project's own rules. The model writes nothing, it says how likely. This measures if it's right.

52 cases for the first three, each settled by a person first. Half are fine and look close to the ones that aren't: "Set the timeout to 30 seconds" against "30 s is what the load balancer allows before it hangs up". Flagging good work costs a newcomer more than missing something, so that column matters most.

```bash
cd web
JEV_API_KEY=... npx tsx ../eval/second-look/measure.ts
JEV_URL=http://localhost:8000/v1/systemone npx tsx ../eval/second-look/measure.ts   # an open model on your machine
```

## Results

No model has been scored yet, so the second look is off unless you turn it on with a key of your own, and nothing on the site claims it works. [A daily run](../../.github/workflows/second-look.yml) fills this in as soon as the repository has a `JEV_API_KEY` secret, and keeps every day's numbers on the `eval-history` branch.

If it flags more than 2 of the 26 good cases, it goes back to being switched off for everybody.

## What this can't say

- The cases are small and we wrote them. Real changes are messier. The fair test is merged pull requests, where nearly every remark is our mistake, and that comes next.
- Nothing here measures the fourth question, about the project's rules.
- It isn't a way to spot AI. We tried [that](../slop/README.md), and what people swear by flags good work as often as bad.
