#!/usr/bin/env node
/**
 * Which files should a reviewer read first?
 *
 * Review pages list files by name, and attention runs out before the list does.
 * This puts the files that have needed the most fixes at the top. It reads the
 * project's own history and nothing else (eval/review-order/README.md).
 *
 *   node order.mjs --base origin/main
 */
import { execFileSync } from "node:child_process";
import { appendFileSync, closeSync, openSync, readSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { changesSince, sort } from "./prove.mjs";

export const FIX = /\b(?:fix(?:es|ed)?|bug|regression|crash|hotfix)\b|:bug:|🐛/i;
export const BOT = /\bbump\b|dependabot|renovate|translation|update dependency|release|version/i;
/** Nobody reviews these line by line, and changelogs would always come first. */
export const SKIP = /(?:^|\/)(?:vendor|node_modules|dist|build|gen(?:erated)?|docs?)\/|\.lock$|lock\.(?:json|yaml)$|go\.sum$|\.min\.|zz_generated|_pb2|\.pb\.|\.(?:snap|svg|png|mdx?|rst|txt|adoc)$|CHANGE|LICENSE/i;
/** With fewer files than this, the order doesn't matter. */
const ENOUGH = 3;

/** How often each file was changed, and how many of those changes were fixes. */
export function history(log, files) {
  const seen = new Map(files.map((f) => [f, { path: f, changes: 0, fixes: 0 }]));
  for (const commit of log.split("\0").slice(1)) {
    const [subject, ...paths] = commit.split("\n"), fix = FIX.test(subject) && !BOT.test(subject), touched = paths.filter(Boolean);
    if (touched.length > 30) continue;
    for (const p of touched) { const s = seen.get(p); if (s) { s.changes++; if (fix) s.fixes++; } }
  }
  return [...seen.values()];
}

const isTest = (path) => sort([{ how: "M", path }]).tests.length > 0;
/** Code before its tests. Then a fix counts for three changes, and equal files stay in the order the page shows them. */
export const rank = (files) => [...files].sort((a, b) => isTest(a.path) - isTest(b.path) || b.changes + 2 * b.fixes - (a.changes + 2 * a.fixes) || (a.path < b.path ? -1 : 1));

/** Written by a program: the project says so in .gitattributes, or the file says so at the top. */
function generated(dir, git, files) {
  const said = git("check-attr", "-z", "linguist-generated", "--", ...files).split("\0"), out = new Set();
  for (let i = 0; i + 2 < said.length; i += 3) if (said[i + 2] === "set" || said[i + 2] === "true") out.add(said[i]);
  for (const f of files) {
    if (out.has(f)) continue;
    const top = Buffer.alloc(1500); let fd;
    try { fd = openSync(join(dir, f), "r"); readSync(fd, top, 0, 1500, 0); if (/\b(?:code|auto|automatically)[- ]?generated\b|\bdo not edit\b/i.test(top.toString("utf8"))) out.add(f); } catch { /* a link or a submodule */ } finally { if (fd !== undefined) closeSync(fd); }
  }
  return out;
}

export function order(dir, base) {
  const git = (...args) => execFileSync("git", args, { cwd: dir, encoding: "utf8", maxBuffer: 256 << 20, stdio: ["ignore", "pipe", "pipe"] });
  const from = git("merge-base", base, "HEAD").trim(), files = changesSince(dir, from).filter((c) => c.how !== "D" && !SKIP.test(c.path)).map((c) => c.path);
  const machine = files.length ? generated(dir, git, files) : new Set(), read = files.filter((f) => !machine.has(f));
  if (read.length < ENOUGH) return [];
  // The whole history, not `-- files`: a path filter would hide how big each commit was.
  return rank(history(git("-c", "core.quotePath=false", "log", from, "--no-merges", "--since=5 years ago", "--no-renames", "--name-only", "--format=%x00%s"), read));
}

const times = (n, word) => `${n} ${word}${n === 1 ? "" : word === "fix" ? "es" : "s"}`;
export function report(files) {
  const known = files.filter((f) => f.fixes > 0).slice(0, 3);
  if (!known.length) return "";
  return `### Read ${known.length === 1 ? "this" : "these"} first\n\nOf the ${files.length} files to review here, start with the code that has needed the most fixes before:\n\n${known.map((f, i) => `${i + 1}. \`${f.path}\`, ${times(f.fixes, "fix")} in ${times(f.changes, "change")}`).join("\n")}\n\nThat's where to start, not a sign that anything is wrong.\n`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const i = process.argv.indexOf("--base"), base = i < 0 ? "origin/HEAD" : process.argv[i + 1];
  try {
    const text = report(order(process.cwd(), base));
    console.log(text || "Too few files, or too little history, for the order to matter.");
    if (text && process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`);
  } catch (e) { console.log(`Couldn't work out an order: ${e.message.split("\n")[0]}`); }
}
