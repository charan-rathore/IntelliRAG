#!/usr/bin/env node
/**
 * Does the new test fail without the fix?
 *
 * Runs the tests that came with a change, puts the code back to how it was, and
 * runs them again. A test that passes both times would have passed before the
 * bug was fixed, so it says nothing about the fix.
 *
 *   node prove.mjs --base origin/main --run "pytest {tests}"
 *
 * It judges the change, never the person, and never guesses who or what wrote it.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

/** Everything a test needs stays as the author left it: fixtures and snapshots too. */
const TEST_FILE = /(?:^|\/)(?:tests?|specs?|__tests__|__mocks__|__snapshots__|testdata|testing|fixtures|e2e)\/|(?:^|\/)(?:test_[^/]+|conftest\.py)$|[._-](?:test|spec)\.[^/]+$|_test\.[^/]+$|(?:Test|Tests|Spec|IT)\.(?:java|kt|scala|cs|swift|php|groovy)$/;
/** The ones a test runner can be handed by name. */
const RUNNABLE = /(?:^|\/)test_[^/]+\.py$|[._-](?:test|spec)\.[cm]?[jt]sx?$|_test\.(?:py|go|rb|dart|exs|cc|cpp)$|_spec\.rb$|(?:Test|Tests|Spec|IT)\.(?:java|kt|scala|cs|swift|php|groovy)$|(?:^|\/)tests\/[^/]+\.rs$/;
/** Changing these can't be what a test checks. */
const PROSE = /\.(?:mdx?|rst|adoc)$|(?:^|\/)(?:LICENSE|CHANGELOG|AUTHORS|CODEOWNERS)[^/]*$|^\.github\//i;

export function sort(changes) {
  const tests = [], run = [], code = [];
  for (const c of changes) {
    if (TEST_FILE.test(c.path)) { tests.push(c); if (c.how !== "D" && RUNNABLE.test(c.path)) run.push(c.path); }
    else if (!PROSE.test(c.path)) code.push(c);
  }
  return { tests, run, code };
}

const git = (dir, ...args) => execFileSync("git", args, { cwd: dir, encoding: "utf8", maxBuffer: 64 << 20, stdio: ["ignore", "pipe", "pipe"] });

export function changesSince(dir, base) {
  const parts = git(dir, "diff", "--name-status", "-z", "--no-renames", base, "HEAD").split("\0"), out = [];
  for (let i = 0; i + 1 < parts.length; i += 2) out.push({ how: parts[i], path: parts[i + 1] });
  return out;
}

const STAND_IN = /^\+\s*(?:export\s+)?class\s+((?:Fake|Mock|Stub|Dummy)\w+)|\b(?:jest|vi)\.mock\(\s*["'`]([^"'`]+)/;
/** The fakes a change writes for itself. A test can only be as right as they are. */
export function standIns(diff) {
  const found = diff.split("\n").filter((l) => l.startsWith("+")).map((l) => STAND_IN.exec(l)).filter(Boolean).map((m) => m[1] ?? m[2]);
  // An error class has no behaviour to get wrong, and a file of the project's own isn't somebody else's library.
  return [...new Set(found)].filter((n) => !/(?:Error|Exception)$/.test(n) && !/^[.@~#]\/?|^\//.test(n));
}

/** A path from somebody's pull request goes to a shell, so it goes in quotes. */
const quoted = (path) => `'${(path.startsWith("-") ? `./${path}` : path).replaceAll("'", `'\\''`)}'`;
/** Inside another Node test run, Node's runner reports every nested run as a pass. */
const ENV = { ...process.env, CI: "1" };
delete ENV.NODE_TEST_CONTEXT;
function runTests(dir, command, files, seconds) {
  const line = command.includes("{tests}") ? command.replaceAll("{tests}", files.map(quoted).join(" ")) : command;
  const r = spawnSync(line, { cwd: dir, shell: true, encoding: "utf8", timeout: seconds * 1000, maxBuffer: 64 << 20, env: ENV });
  const said = `${r.stdout ?? ""}${r.stderr ?? ""}`.trim().split("\n").slice(-25).join("\n");
  return { end: r.error?.code === "ETIMEDOUT" ? "slow" : r.status === 0 ? "pass" : r.status === 127 ? "absent" : "fail", said };
}

/** One at a time when the command takes names, so a good test can't vouch for the one beside it. */
const grouped = (command, run) => (command.includes("{tests}") && run.length <= 12 ? run.map((f) => [f]) : [run]);

/** Tests and no fix: a bug report anyone can run. `shown`: at least one fails today. */
function reproduce(dir, command, run, seconds) {
  const before = grouped(command, run).map((files) => ({ files, ...runTests(dir, command, files, seconds) }));
  const odd = before.find((b) => b.end === "absent" || b.end === "slow");
  if (odd) return { verdict: odd.end, said: odd.said, run };
  return { verdict: before.some((b) => b.end === "fail") ? "shown" : "no-code", run, before };
}

/**
 * `proven`: every test file fails without the change. `partly`: some do.
 * `unproven`: they all pass without it. Anything else means nothing was learnt.
 */
export function prove({ dir, base, command, seconds = 600 }) {
  if (git(dir, "status", "--porcelain", "--untracked-files=no").trim()) return { verdict: "dirty" };
  const from = git(dir, "merge-base", base, "HEAD").trim(), { run, code } = sort(changesSince(dir, from));
  if (!code.length) return run.length ? reproduce(dir, command, run, seconds) : { verdict: "no-code" };
  if (!run.length) return { verdict: "no-tests", code };
  const now = runTests(dir, command, run, seconds);
  if (now.end !== "pass") return { verdict: now.end === "fail" ? "broken" : now.end, said: now.said, run };
  const groups = grouped(command, run), before = [], fakes = standIns(git(dir, "diff", "-U0", "--no-renames", from, "HEAD", "--", ...run));
  try {
    for (const c of code) git(dir, ...(c.how === "A" ? ["rm", "-q", "-f", "--", c.path] : ["checkout", from, "--", c.path]));
    for (const files of groups) before.push({ files, ...runTests(dir, command, files, seconds) });
  } finally {
    git(dir, "reset", "-q", "--hard", "HEAD");
  }
  if (before.some((b) => b.end === "slow" || b.end === "absent")) return { verdict: "slow", run, before };
  const caught = before.filter((b) => b.end === "fail").length;
  return { verdict: caught === before.length ? "proven" : caught ? "partly" : "unproven", run, code, before, fakes };
}

/** Said beside a pass, because this is what a pass can't show. */
const faked = (r) => (r.fakes?.length ? `\n\nOne thing this can't show: the tests use a stand-in written for them (${r.fakes.slice(0, 4).map((f) => `\`${f}\``).join(", ")}). If the real one behaves differently, the bug may not exist. Try it once against the real one.` : "");
const list = (files) => files.map((f) => `- \`${f}\``).join("\n");
export function report(r) {
  const passing = (r.before ?? []).filter((b) => b.end === "pass").flatMap((b) => b.files), failing = (r.before ?? []).find((b) => b.end === "fail");
  const shown = failing ? `\n\n<details><summary>How it failed without the change</summary>\n\n\`\`\`\n${failing.said.replaceAll("```", "'''")}\n\`\`\`\n\nWorth a glance: it should fail because of the bug, not because a file is missing.\n</details>` : "";
  switch (r.verdict) {
    case "proven": return `### The tests fail without this change\n\nSo they do check it.${faked(r)}${shown}`;
    case "partly": return `### Some of the tests pass without this change\n\nThese pass on the old code too, so they don't show that it was fixed:\n\n${list(passing)}${faked(r)}${shown}`;
    case "unproven": return `### The tests pass without this change\n\nThey pass on the old code too, so they don't show that anything was fixed:\n\n${list(passing)}\n\nThat's expected for a refactor. For a bug fix, ask for a test that fails first.`;
    case "shown": return `### These tests fail on the code as it is\n\nThere's no fix here, only a way to see the problem:\n\n${list(r.before.filter((b) => b.end === "fail").flatMap((b) => b.files))}\n\n\`\`\`\n${failing.said.replaceAll("```", "'''")}\n\`\`\`\n\nTwo things only a person can answer: is what the test expects right, and would anyone run into this?`;
    case "no-tests": return "### No test came with this change\n\nCode changed, and no test file did.";
    case "no-code": return "### Nothing to check\n\nOnly tests or docs changed.";
    case "broken": return `### The tests don't pass yet\n\nSo there's nothing to compare.\n\n\`\`\`\n${r.said}\n\`\`\``;
    case "absent": return `### The test command wasn't found\n\n\`\`\`\n${r.said}\n\`\`\``;
    case "dirty": return "### There are uncommitted changes\n\nCommit or stash them first. This puts files back and forth, and would lose them.";
    default: return "### The tests took too long\n\nSo there's no answer.";
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = (name, or) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? or : process.argv[i + 1]; };
  const command = arg("run"), base = arg("base", "origin/HEAD");
  if (!command) { console.error('Usage: prove.mjs --run "pytest {tests}" [--base origin/main] [--minutes 10] [--strict]'); process.exit(2); }
  const r = prove({ dir: process.cwd(), base, command, seconds: 60 * Number(arg("minutes", 10)) }), text = report(r);
  console.log(text);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `verdict=${r.verdict}\n`);
  process.exit(process.argv.includes("--strict") && ["unproven", "partly", "no-tests"].includes(r.verdict) ? 1 : 0);
}
