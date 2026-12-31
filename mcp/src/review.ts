/** The checks behind /review, for an agent about to open a pull request and for whoever reviews one. */
import { execFileSync } from "node:child_process";
import { lstatSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { asked, familyOf, RepoReader, type Neighbours, type PullFile } from "../../web/src/lib/pr-review";
import { pullFrom, questions, readPull, type Review } from "../../web/src/lib/pr-review-run";
import { neighbours } from "../../web/src/lib/pr-review.server";
import { insideRoot, mcpRoot } from "./corpus";
import { githubApi } from "../../web/src/lib/rag/github";
import { jevFrom, JevError, JEV_MODEL } from "../../web/src/lib/jev";
import { asks, understood, type Said } from "../../web/src/lib/explain";
import { kindOf } from "../../web/src/lib/pr-review-run";
import { certain, codeRules, secondLook, type Remark } from "../../web/src/lib/second-look";

const LIMITS = "Found by name, so a function called through a string or a re-export can be missed.";
function around(a: Neighbours): string[] {
  return [
    ...a.left.map((l) => `LEFT BEHIND: ${l.name}() ${l.how === "gone" ? "is gone" : `changed from ${l.was} to ${l.now}`}, and ${l.count} ${l.count === 1 ? "call" : "calls"} outside the change still ${l.count === 1 ? "uses" : "use"} it:\n${l.places.map((p) => `  ${p.path}:${p.line}  ${p.text}`).join("\n")}${l.count > l.places.length ? `\n  and ${l.count - l.places.length} more` : ""}`),
    ...a.twins.map((t) => `ALREADY HERE: ${t.path} adds ${t.name}(), and ${t.place.path}:${t.place.line} has one. Read it, and use it if it does the same job.`),
  ];
}

/** Your side and theirs, merged in memory. Nothing in the folder moves. Null when git is too old to say (before 2.38). */
function clashes(git: (...a: string[]) => string, from: string): string[] | null {
  let mine = "HEAD";
  // What isn't committed counts too. This writes an unnamed commit that git clears away by itself.
  try { mine = git("-c", "user.name=intellirag", "-c", "user.email=intellirag@localhost", "stash", "create").trim() || "HEAD"; } catch { /* the commits alone, then */ }
  try { git("merge-tree", "--write-tree", "--name-only", "--no-messages", "-z", from, mine); return []; }
  catch (e) { const x = e as { status?: number; stdout?: string }; return x.status === 1 && x.stdout ? x.stdout.split("\0").slice(1).filter(Boolean) : null; }
}

const remark = (r: Remark) => `${r.path}:${r.line}  ${r.text ? `${r.text}\n    ` : ""}${r.say}${r.likely === undefined ? "" : ` (${Math.round(r.likely * 100)}% likely)`}`;
const NAME: Partial<Record<Remark["kind"], string>> = { secret: "A KEY", conflict: "CONFLICT MARKER", leftover: "LEFT IN" };

/** The change in a folder: what's different from where it left the main branch. */
function changeIn(path: string, base?: string) {
  const run = (cwd: string, ...a: string[]) => execFileSync("git", ["-c", "core.fsmonitor=false", ...a], { cwd, encoding: "utf8", maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "pipe"] });
  const root = mcpRoot(), at = insideRoot(path, root); let dir: string;
  if (!at) throw new Error(`check_changes reads only inside ${root}. "${path}" resolves outside it. Set INTELLIRAG_MCP_ROOT to the tree this server should read.`);
  try { dir = run(at, "rev-parse", "--show-toplevel").trim(); } catch { throw new Error(`${path} isn't in a git repository.`); }
  if (!insideRoot(dir, root)) throw new Error(`check_changes reads only inside ${root}, and this repository starts above it at ${dir}. Set INTELLIRAG_MCP_ROOT to that folder.`);
  const git = (...a: string[]) => run(dir, ...a), first = (...tries: string[]) => { for (const t of tries) try { return git("rev-parse", "--verify", "-q", "--end-of-options", `${t}^{commit}`).trim(); } catch { /* the next one */ } return null; };
  const from = base ? first(base) : first("origin/HEAD", "origin/main", "origin/master", "main", "master");
  if (!from) throw new Error(base ? `No branch or commit "${base}".` : "Couldn't tell which branch to compare with. Pass base.");
  let fork = from; try { fork = git("merge-base", from, "HEAD").trim(); } catch { /* no shared history: compare with it directly */ }
  const list = (...a: string[]) => git("-c", "core.quotePath=false", ...a, "-z").split("\0").filter(Boolean), added = list("ls-files", "--others", "--exclude-standard");
  // A link can point out of the repository, so links aren't followed.
  const read = (p: string) => { try { const s = lstatSync(join(dir, p)); return s.isFile() && s.size <= 2 << 20 ? readFileSync(join(dir, p), "utf8") : null; } catch { return null; } };
  const files: PullFile[] = git("-c", "core.quotePath=false", "diff", "-M", "--no-color", "--no-ext-diff", "--no-textconv", "--src-prefix=a/", "--dst-prefix=b/", fork).split(/^diff --git /m).slice(1).map((d) => ({ filename: (/^\+\+\+ b\/(.*?)\t?$/m.exec(d) ?? /^--- a\/(.*?)\t?$/m.exec(d))?.[1] ?? "", status: "modified", patch: d.includes("\n@@") ? d.slice(d.indexOf("\n@@") + 1) : null, additions: 0, deletions: 0 }));
  // Files git doesn't know yet are part of the change too.
  for (const p of added) if (familyOf(p)) { const t = read(p); if (t !== null) files.push({ filename: p, status: "added", patch: `@@ -0,0 +1 @@\n${t.split("\n").map((l) => `+${l}`).join("\n")}`, additions: 0, deletions: 0 }); }
  return { git, from, fork, files, list, added, read };
}

export async function checkChanges(path: string, base?: string, about = "") {
  const { git, from, fork, files, list, added, read } = changeIn(path, base);
  if (!files.length) return { text: "Nothing has changed since the base.", data: { changed: 0, left: [], twins: [] } };
  const reader = new RepoReader(asked(files), files.map((f) => f.filename));
  for (const p of new Set([...list("ls-files"), ...added])) if (reader.wants(p, 0)) { const t = read(p); if (t !== null) reader.look(p, t); }
  const a = reader.answer(null), sure = certain(files), clash = clashes(git, from), coded = files.some((f) => familyOf(f.filename));
  const found = [
    ...(clash?.length ? [`WON'T MERGE: ${clash.join(", ")} changed on both sides. Bring the main branch in and settle it first. (Compared with the copy of it here, so fetch if it's old.)`] : []),
    ...sure.map((r) => `${NAME[r.kind]}: ${remark(r)}`), ...around(a),
  ];
  // Only for your own change, with your own key, from your own machine.
  const jev = jevFrom(process.env), said = [about, git("log", "--format=%B", `${fork}..HEAD`)].join("\n").trim(); let look: Remark[] = [], more = "";
  if (jev) try {
    const guides = list("ls-files").filter((p) => /^(?:\.github\/|docs\/)?(?:contributing|styleguide|style_guide)\.(?:md|rst|txt)$/i.test(p)).slice(0, 2).flatMap((p) => { const text = read(p); return text ? [{ path: p, text }] : []; });
    const r = await secondLook(jev, files, said, codeRules(guides)); look = r.remarks;
    more = look.length ? `A second look, by ${jev.model ?? JEV_MODEL}. These are guesses with a place to check, so read each one before you change anything:\n${look.map((x) => `- ${remark(x)}`).join("\n")}` : `A second look by ${jev.model ?? JEV_MODEL} asked ${r.asked} ${r.asked === 1 ? "question" : "questions"} about comments, swallowed errors, unrelated edits and the project's own rules. Nothing stood out.`;
  } catch (e) { more = `The second look didn't happen. ${e instanceof JevError ? e.message : "Something went wrong."} The rest of this doesn't depend on it.`; }
  const text = [found.length ? `${found.join("\n\n")}\n\nFix or explain each before opening a pull request. ${LIMITS}`
    : coded ? `Checked ${files.length} changed ${files.length === 1 ? "file" : "files"} against ${a.files} in the repository. Nothing outside the change calls a function it removed or changed, and no function it adds shares a name with one already here.${clash ? " It merges cleanly with the main branch as it is here." : ""} ${LIMITS}`
    : "The change has no Python, JavaScript, TypeScript, Go or Rust, so there was nothing to check.", more].filter(Boolean).join("\n\n");
  return { text, data: { changed: files.length, files: a.files, left: a.left, twins: a.twins, conflicts: clash, sure, look } };
}

/**
 * The person answers, not the agent. Without answers it gives the questions; with them, it says which ones a
 * maintainer would still have to ask about.
 */
export async function explainChange(path: string, base: string | undefined, said: Partial<Said>) {
  const { files } = changeIn(path, base);
  if (!files.length) return { text: "Nothing has changed since the base, so there's nothing to explain yet.", data: { ready: false } };
  const lines = { code: 0, tests: 0, docs: 0, made: 0 };
  for (const f of files) lines[kindOf(f.filename)] += (f.patch ?? "").split("\n").filter((l) => /^[+-](?![+-]{2})/.test(l)).length;
  const r = { asked: asked(files), touched: files.map((f) => f.filename), lines, earlier: null }, all = asks(r);
  const open = await understood(all, said, r, files, jevFrom(process.env)), ready = open.every((o) => o.still === null);
  const text = [
    ...open.map((o) => `${o.still === null ? "OK" : said[o.id]?.trim() ? "NOT YET" : "ASK"}: ${o.ask}\n  ${o.still ?? said[o.id]!.trim()}`),
    ready ? "Every answer points at this change. Use their words as the pull request's description. Don't rewrite them." : "Put these to the person who will send it, in this order, and wait. Don't answer for them, and don't suggest an answer: a maintainer will ask them the same things. If they don't know, open the code with them at the line it's about and ask what they see.",
  ].join("\n\n");
  return { text, data: { ready, questions: open } };
}

export async function checkPull(link: string, token?: string) {
  const pr = pullFrom(link);
  if (!pr) throw new Error("Give the pull request's link, or owner/name#12.");
  const pull = await readPull(pr.repo, pr.number, (p) => githubApi(p, token));
  let why = ""; const near = await neighbours(pr.repo, pull.head, pull.asked, pull.touched).catch((e: { why?: string }) => { why = e.why === "big" ? "it's over 300 MB packed" : "GitHub didn't send it"; return null; });
  const r: Review = { ...pull, around: near }, ask = questions(r), l = r.lines;
  const text = [
    `${r.title} (${r.repo}#${r.number}, ${r.state})`, `${r.files} files. Lines changed: ${l.code} code, ${l.tests} tests, ${l.docs} docs, ${l.made} written by a tool.`,
    r.earlier === null ? "Earlier attempts: GitHub wouldn't search just now, so unknown." : r.earlier.length ? `Earlier attempts: ${r.earlier.map((e) => `#${e.number} for #${e.issue} (${e.state})`).join(", ")}. Read why those stopped first.` : r.issues.length ? `Earlier attempts: none by anyone else for ${r.issues.map((i) => `#${i}`).join(", ")}.` : "Earlier attempts: it names no issue it closes.",
    ...(near ? around(near).length ? around(near) : ["Rest of the repository: nothing calls what it removed or changed, and nothing it adds shares a name with what's there."] : [`Rest of the repository: not read, because ${why}. Don't say it's fine.`]),
    r.first.length ? `Read first: ${r.first.slice(0, 3).map((f) => `${f.path} (${f.fixes} of its last ${f.changes} changes were fixes)`).join(", ")}` : "",
    ask.length ? `Questions for the author:\n${ask.map((q) => `- ${q}`).join("\n")}` : "",
    r.unread ? `GitHub didn't show the changes in ${r.unread} files, so they weren't checked.` : "",
  ].filter(Boolean).join("\n\n");
  const { asked: _names, ...rest } = r;
  return { text, data: { ...rest, around: near && { files: near.files, left: near.left, twins: near.twins }, questions: ask } };
}
