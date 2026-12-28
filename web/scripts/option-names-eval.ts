/**
 * Every option a repo's docs define under a joined-up name (`retryDelay`),
 * asked for in plain words ("what does the retry delay do?"), and every short
 * flag asked for by itself. Right means the quoted lines are the ones that
 * define it. Up to twelve per repo, spread evenly, so one long page can't decide it.
 *   npx tsx scripts/option-names-eval.ts --repos <folder> [--misses]
 */
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { asMarkdown, askRepo, docsWorthReading, type Library } from "../src/lib/ask-repo";

const dir = process.argv[process.argv.indexOf("--repos") + 1]!, misses = process.argv.includes("--misses"), PER_REPO = 12;
const words = (n: string) => n.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/([A-Z])([A-Z][a-z])/g, "$1 $2").toLowerCase();
const total = { names: { asked: 0, right: 0, wrong: 0, no: 0 }, flags: { asked: 0, right: 0, wrong: 0, no: 0 } };

for (const name of readdirSync(dir)) {
  const root = join(dir, name);
  const files = execFileSync("git", ["ls-files", "-z"], { cwd: root, maxBuffer: 1 << 28 }).toString().split("\0").filter(Boolean).flatMap((path) => { try { return [{ path, size: statSync(join(root, path)).size }]; } catch { return []; } });
  const docs = docsWorthReading(files).slice(0, 100).map((path) => ({ path, text: readFileSync(join(root, path), "utf8").replace(/\r\n?/g, "\n") }));
  if (!docs.length) continue;
  const lib: Library = { repo: name.replace("__", "/"), docs, left: 0 }, all = docs.map((d) => d.text).join("\n");
  const defined = new Map<string, { kind: "names" | "flags"; ask: string }>();
  for (const d of docs) for (const line of asMarkdown(d.path, d.text).split("\n")) {
    // Defined where it opens a table row, a heading or a list item that goes on to say something.
    const opt = /^(?:\|\s*|#{2,6}\s+|\s*[-*]\s+)`([a-z][a-z0-9]*(?:[A-Z][a-z0-9]+)+)`(.*)$/.exec(line);
    if (opt && (/^#/.test(line) || (opt[2]!.match(/[a-z]{3,}/gi)?.length ?? 0) > 3) && !all.toLowerCase().includes(words(opt[1]!))) defined.set(opt[1]!, { kind: "names", ask: `What does the ${words(opt[1]!)} do?` });
    const flag = /^(?:\|\s*|#{2,6}\s+|\s*[-*]\s+)`?(-[A-Za-z])`?\s*[,/|]\s*`?(--[a-z][\w-]+)(.*)$/.exec(line);
    if (flag && (flag[3]!.match(/[a-z]{3,}/gi)?.length ?? 0) > 2) defined.set(`${flag[1]} ${flag[2]}`, { kind: "flags", ask: `What does ${flag[1]} do?` });
  }
  const list = [...defined], step = Math.max(1, list.length / PER_REPO);
  for (let i = 0; i < Math.min(PER_REPO, list.length); i++) {
    const [id, { kind, ask }] = list[Math.floor(i * step)]!, a = askRepo(lib, ask), t = total[kind], key = kind === "flags" ? id.split(" ")[1]! : id;
    const doc = docs.find((d) => d.path === a.path), lines = doc?.text.split("\n") ?? [], first = a.lines[0] ?? 0;
    // The line itself, or the section it opened under that name.
    const near = lines.slice(Math.max(0, first - 8), first + 1).join("\n");
    t.asked += 1;
    if (a.outcome === "refused") t.no += 1; else if (a.quotes.some((q) => q.text.includes(key) || q.heading?.includes(key)) || near.includes(key)) t.right += 1; else t.wrong += 1;
    if (misses && (a.outcome === "refused" || !near.includes(key))) console.log(lib.repo, "|", ask, "|", id, "=>", a.outcome, a.path, a.lines[0] ?? "", a.quotes[0]?.text.slice(0, 90) ?? "");
  }
}
console.table(total);
