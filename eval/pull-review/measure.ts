/**
 * Is it right when it speaks, and does it speak when it should?
 *
 *   cd web && npx tsx ../eval/pull-review/measure.ts <a git clone> [commits, 200 by default]
 *
 * 1. Merged changes, as they were. People reviewed these and the tests passed,
 *    so a call "left behind" is almost always our mistake.
 * 2. Today's code with one function taken away, for up to 300 functions that
 *    another file calls. Every one should be noticed. Examples, benchmarks and
 *    vendored code are left out, as they are in the check.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { asked, familyOf, isAside, isTest, RepoReader, type Asked } from "../../web/src/lib/pr-review";

const [dir, n = "200"] = process.argv.slice(2);
const git = (...a: string[]) => execFileSync("git", a, { cwd: dir, encoding: "utf8", maxBuffer: 1 << 30, stdio: ["ignore", "pipe", "ignore"] });
const out = { commits: 0, left: 0, twins: 0, taken: 0, noticed: 0 };

for (const row of git("log", "--no-merges", "-n", n, "--format=%H %s").trim().split("\n")) {
  const sha = row.slice(0, 40); let raw: string;
  try { raw = git("diff", "-M", "--no-color", "--src-prefix=a/", "--dst-prefix=b/", `${sha}~1`, sha); } catch { continue; }
  const files = raw.split(/^diff --git /m).slice(1).map((d) => ({ filename: (/^\+\+\+ b\/(.*)$/m.exec(d) ?? /^--- a\/(.*)$/m.exec(d))?.[1] ?? "x", status: "modified", patch: d.includes("\n@@") ? d.slice(d.indexOf("\n@@") + 1) : null, additions: 0, deletions: 0 }));
  if (!files.some((f) => familyOf(f.filename) && !isTest(f.filename))) continue;
  out.commits++; const names = asked(files); if (!names.length) continue;
  const r = new RepoReader(names, files.map((f) => f.filename));
  let hits: string[] = []; try { hits = git("grep", "-lwF", ...names.flatMap((x) => ["-e", x.name]), sha).trim().split("\n"); } catch { /* none */ }
  for (const h of hits) { const p = h.slice(41); if (r.wants(p, 0)) r.look(p, git("show", `${sha}:${p}`)); }
  const a = r.answer(sha);
  if (a.left.length) { out.left++; console.log("left", sha.slice(0, 8), a.left[0]!.how, a.left[0]!.name, a.left[0]!.places[0]!.path); }
  if (a.twins.length) { out.twins++; console.log("twin", sha.slice(0, 8), a.twins[0]!.name, a.twins[0]!.path, a.twins[0]!.place.path); }
}

// Every definition, found the plain way: grep for the word that starts one.
const paths = git("ls-files").trim().split("\n").filter((p) => familyOf(p)), text = new Map(paths.map((p) => { try { return [p, readFileSync(join(dir!, p), "utf8")] as const; } catch { return [p, ""] as const; } }));
const words = new Map<string, Set<string>>();
for (const [p, t] of text) for (const m of t.matchAll(/([\w$]{6,})\s*\(/g)) { const s = words.get(m[1]!) ?? new Set(); s.add(p); words.set(m[1]!, s); }
const defs: Array<{ name: string; path: string; line: string }> = [];
for (const [p, t] of text) if (!isTest(p) && !isAside(p)) for (const l of t.split("\n")) { const m = /^\s*(?:export |pub(?:\(crate\))? |async |default )*(?:def|func|function|fn) (?:\([^)]*\) )?([\w$]{6,})/.exec(l); if (m && /[a-z\d]_[a-z\d]|[a-z][A-Z]/.test(m[1]!) && !m[1]!.startsWith("__")) defs.push({ name: m[1]!, path: p, line: l }); }
const once = defs.filter((d) => defs.filter((x) => x.name === d.name).length === 1 && [...(words.get(d.name) ?? [])].some((p) => p !== d.path && !isAside(p) && familyOf(p) === familyOf(d.path)));
for (const d of once.filter((_, i) => i % Math.max(1, Math.ceil(once.length / 300)) === 0)) {
  const names: Asked[] = asked([{ filename: d.path, status: "modified", patch: `@@ -1 +0,0 @@\n-${d.line}`, additions: 0, deletions: 1 }]), r = new RepoReader(names, [d.path]);
  for (const p of words.get(d.name)!) if (r.wants(p, 0)) r.look(p, p === d.path ? text.get(p)!.replace(d.line, "") : text.get(p)!);
  out.taken++; if (r.answer(null).left.length) out.noticed++; else console.log("missed", d.name, d.path, [...words.get(d.name)!].filter((p) => p !== d.path).slice(0, 2).join(" "));
}
console.log(dir!.split("/").at(-1), JSON.stringify(out));
