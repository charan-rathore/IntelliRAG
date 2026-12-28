#!/usr/bin/env node
/**
 * Has somebody already tried to fix this issue?
 *
 * Of everything we measured, this told the pull requests maintainers label as
 * slop from the ones they merge better than anything about how they look
 * (eval/slop/README.md). It lists the earlier attempts. It blocks nothing.
 */
import { appendFileSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

/** The issues a pull request says it closes, read the way GitHub reads them. */
export function closes(text, repo) {
  const said = (text ?? "").replace(/<!--[\s\S]*?-->/g, "").replace(/```[\s\S]*?```/g, ""), out = new Set();
  for (const m of said.matchAll(/\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?):?\s+(?:([\w.-]+\/[\w.-]+)?#|https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/issues\/)(\d+)\b/gi)) {
    const where = m[1] ?? m[2];
    if (!where || where.toLowerCase() === repo.toLowerCase()) out.add(Number(m[3]));
  }
  return [...out];
}

/** Earlier pull requests by other people for the same issues, newest first. */
export async function attempts({ repo, number, body, author, created, ask }) {
  const issues = closes(body, repo).slice(0, 5), found = new Map();
  for (const issue of issues) {
    const { items } = await ask(`/search/issues?per_page=50&sort=created&q=${encodeURIComponent(`repo:${repo} is:pr ${issue} in:body,title`)}`);
    for (const p of items) if (p.number !== number && p.user?.login !== author && p.created_at < created && closes(p.body, repo).includes(issue)) found.set(p.number, { number: p.number, issue, url: p.html_url, state: p.pull_request?.merged_at ? "merged" : p.state });
  }
  return { issues, earlier: [...found.values()].sort((a, b) => b.number - a.number) };
}

export function report({ issues, earlier }) {
  if (!issues.length) return "";
  if (!earlier.length) return "### Nobody else has tried this issue\n";
  const words = { open: "still open", merged: "merged", closed: "closed without merging" }, open = earlier.some((e) => e.state === "open");
  return `### This issue has been tried ${earlier.length === 1 ? "once" : `${earlier.length} times`} before\n\n${earlier.slice(0, 8).map((e) => `- [#${e.number}](${e.url}) for #${e.issue}, ${words[e.state]}`).join("\n")}\n\n${open ? "Is this one different from the one that's open?" : "Worth reading why those stopped before reviewing this one."}\n`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8")), pr = event.pull_request, repo = event.repository?.full_name;
  if (!pr) { console.log("Not a pull request, so there's nothing to look up."); process.exit(0); }
  const ask = async (path) => {
    const r = await fetch(`${process.env.GITHUB_API_URL ?? "https://api.github.com"}${path}`, { headers: { Accept: "application/vnd.github+json", ...(process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}) }, signal: AbortSignal.timeout(20_000) });
    if (!r.ok) throw new Error(`GitHub answered ${r.status}`);
    return r.json();
  };
  try {
    const text = report(await attempts({ repo, number: pr.number, body: `${pr.title}\n${pr.body ?? ""}`, author: pr.user?.login, created: pr.created_at, ask }));
    console.log(text || "It names no issue, so there's nothing to look up.");
    if (text && process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`);
  } catch (e) { console.log(`Couldn't look up earlier attempts: ${e.message}`); }
}
