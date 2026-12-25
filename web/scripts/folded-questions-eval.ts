/**
 * Questions a project answers itself, asked back word for word: the ones it
 * keeps in a fold (<summary>How do I …?</summary>) or as the title of a page.
 * Right means the lines quoted come from under that question. Repeating the
 * question is wrong.
 *   npx tsx scripts/folded-questions-eval.ts --repos <folder> [--misses]
 */
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { askRepo, docsWorthReading, type Library } from "../src/lib/ask-repo";

const dir = process.argv[process.argv.indexOf("--repos") + 1]!, misses = process.argv.includes("--misses");
const bare = (t: string) => t.toLowerCase().replace(/<[^>]+>/g, "").replace(/[^\p{L}\p{N}]/gu, "");
const total = { folds: { asked: 0, right: 0, repeated: 0, elsewhere: 0, no: 0 }, titles: { asked: 0, right: 0, repeated: 0, elsewhere: 0, no: 0 } };
for (const name of readdirSync(dir)) {
  const root = join(dir, name);
  const files = execFileSync("git", ["ls-files", "-z"], { cwd: root, maxBuffer: 1 << 28 }).toString().split("\0").filter(Boolean).flatMap((path) => { try { return [{ path, size: statSync(join(root, path)).size }]; } catch { return []; } });
  const docs = docsWorthReading(files).slice(0, 100).map((path) => ({ path, text: readFileSync(join(root, path), "utf8").replace(/\r\n?/g, "\n") }));
  if (!docs.length) continue;
  const lib: Library = { repo: name.replace("__", "/"), docs, left: 0 };
  for (const d of docs) {
    const lines = d.text.split("\n"), asked: Array<{ kind: "folds" | "titles"; q: string; from: number; to: number }> = [];
    lines.forEach((l, i) => {
      const fold = /<summary[^>]*>\s*(.+?\?)\s*(?:<\/\w+>\s*)*<\/summary>/i.exec(l)?.[1], end = fold ? lines.findIndex((x, n) => n > i && /<\/details>/i.test(x)) : -1;
      if (fold) asked.push({ kind: "folds", q: fold.replace(/<[^>]+>/g, ""), from: i + 2, to: end < 0 ? i + 40 : end + 1 });
      const title = i > 0 && i < 12 && /^(?:---|\+\+\+)/.test(lines[0]!) ? /^title\s*[:=]\s*["']?(.+?\?)["']?\s*$/.exec(l)?.[1] : null;
      if (title) asked.push({ kind: "titles", q: title, from: i + 2, to: lines.length });
    });
    for (const { kind, q, from, to } of asked) {
      const a = askRepo(lib, q), t = total[kind], said = a.quotes.filter((x) => bare(x.text) !== bare(q) && !bare(x.text).startsWith("title")), at = a.lines[0] ?? 0;
      t.asked += 1;
      const how = a.outcome === "refused" ? "no" : !said.length || /^(?:---|\+\+\+)/.test(a.quotes[0]!.text) ? "repeated" : a.path === d.path && at >= from && at <= to ? "right" : "elsewhere";
      t[how] += 1;
      if (misses && how !== "right") console.log(how, "|", lib.repo, d.path, "|", q, "=>", a.path, at, a.quotes[0]?.text.slice(0, 90) ?? "");
    }
  }
}
console.table(total);
