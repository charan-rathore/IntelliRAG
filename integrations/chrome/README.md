# IntelliRAG for GitHub

One button in the corner of GitHub's own pages. It does nothing until you press it.

| On | It asks | It answers |
| --- | --- | --- |
| an issue | Is it free? | who has it, if anybody else wants it fixed, how often this project merges newcomers, which file to open |
| your pull request | Check it before they do | conflicts, callers you didn't touch, earlier tries at the same issue, keys and debug lines left in |
| somebody else's | What did it miss? | the same, and the fair questions to ask them |
| a project's list | Which need you? | approved and waiting, racing for one issue, already fixed, answered you, never replied to; each marked in the list |

## Install

It isn't in the Chrome Web Store yet.

1. Download [this folder](dist), or the repo as a zip.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Press **Load unpacked** and pick `integrations/chrome/dist`.

Works in Edge, Brave and Arc too.

## What it can see

- It runs on github.com only, and stays off private projects: their names never leave the page.
- It asks GitHub's public API, and IntelliRAG's server for the parts that need the whole repo read. The server gets a public project's name, an issue or pull request number and the names of functions that changed. It keeps none of it.
- A GitHub token is optional and goes to api.github.com only. So is a decision-model key, used on your own pull requests.
- Keys live in the extension's storage. The page's half of the extension never asks for them.
- It can't write anything to GitHub.

## Build

`node build.mjs` bundles `src/`, using the same code as the site, into `dist/`. The bundle is committed so nobody has to.
