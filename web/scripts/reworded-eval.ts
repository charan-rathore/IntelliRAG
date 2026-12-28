/**
 * The same question, asked the way people ask it. The answer mustn't move.
 *
 *   npx tsx scripts/reworded-eval.ts [--repos <folder of checkouts>] [--check]
 *
 * There is no answer key, so none can be wrong: whatever the plain question
 * gets, "hey, can someone tell me ...? thanks!" has to get too, from the same
 * file and line. The second exam is that every quote is on the line it claims.
 * Without --repos it runs on the two READMEs checked in here.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { asMarkdown, askRepo, docsWorthReading, type Answer, type Library } from "../src/lib/ask-repo";
import { bones } from "../src/lib/landing-ask";

const QUESTIONS = ["How do I install it?", "How do I run the tests?", "How do I contribute?", "What license is it under?", "How do I report a bug?", "Which Python version do I need?", "How do I build the docs?", "Does it work on Windows?", "How do I set a timeout?", "How do I turn on debug logging?", "Can I use it with Docker?", "How do I upgrade?"];
const low = (q: string) => q[0]!.toLowerCase() + q.slice(1);
export const REWORDED: Record<string, (q: string) => string> = {
  "all lowercase": (q) => q.toLowerCase(), "ALL CAPITALS": (q) => q.toUpperCase(), "no question mark": (q) => q.replace("?", ""), "two of them": (q) => `${q}??`,
  "hey, ...": (q) => `hey, ${q}`, "... please?": (q) => q.replace("?", " please?"), "... thanks!": (q) => `${q} thanks!`, "can someone tell me ...": (q) => `Can someone tell me ${low(q)}`,
  "I'm new here. ...": (q) => `I'm new here. ${q}`, "stray spaces": (q) => `  ${q.replace(/ /g, "  ")} `, "in quotation marks": (q) => `\u201c${q}\u201d`, "in bold": (q) => `**${q}**`, "from a list": (q) => `- ${q}`,
  "how to ...": (q) => q.replace("How do I", "How to"), "how can I ...": (q) => q.replace("How do I", "How can I"), "how do we ...": (q) => q.replace("How do I", "How do we"),
};

const walk = (dir: string, at = dir): Array<{ path: string; size: number }> => readdirSync(at).flatMap((n) => {
  if (n === ".git" || n === "node_modules") return [];
  const p = join(at, n), s = statSync(p, { throwIfNoEntry: false });
  return !s ? [] : s.isDirectory() ? walk(dir, p) : [{ path: relative(dir, p), size: s.size }];
});
const checkout = (dir: string, repo: string): Library => {
  let size = 0;
  const docs = docsWorthReading(walk(dir)).slice(0, 100).flatMap((path) => {
    const text = size < 1_600_000 ? readFileSync(join(dir, path), "utf8").replace(/\r\n?/g, "\n") : "";
    size += text.length;
    return text.trim() && !text.includes("\0") ? [{ path, text }] : [];
  });
  return { repo, docs, left: 0 };
};
const folder = process.argv.includes("--repos") ? process.argv[process.argv.indexOf("--repos") + 1]! : null, here = resolve(import.meta.dirname, "../../eval/repo-support/fixtures");
const libraries = folder ? readdirSync(folder).filter((n) => statSync(join(folder, n)).isDirectory()).map((n) => checkout(join(folder, n), n.replace("_", "/")))
  : [["sindresorhus/p-queue", "p-queue.md"], ["redis/node-redis", "node-redis-README.md"]].map(([repo, file]): Library => ({ repo: repo!, left: 0, docs: [{ path: "README.md", text: readFileSync(join(here, file!), "utf8") }] }));

const same = (a: Answer, b: Answer) => a.outcome === b.outcome && a.path === b.path && a.lines.join() === b.lines.join();
let asked = 0, held = 0, quotes = 0, placed = 0;
const moved: string[] = [], misplaced: string[] = [];
for (const lib of libraries) for (const q of QUESTIONS) {
  const plain = askRepo(lib, q);
  if (plain.outcome === "found") {
    const doc = lib.docs.find((d) => d.path === plain.path), lines = doc ? asMarkdown(doc.path, doc.text).split("\n") : [], shown = bones(plain.lines.map((n) => lines[n - 1]).join(" "));
    for (const { text } of plain.quotes) { quotes++; if (shown.includes(bones(text).slice(0, 32)) && shown) placed++; else misplaced.push(`${lib.repo}: ${q} "${text.slice(0, 80)}" isn't on ${plain.path}:${plain.lines.join(",")}`); }
  }
  for (const [how, reword] of Object.entries(REWORDED)) {
    const r = reword(q);
    if (r === q) continue;
    asked++;
    const b = askRepo(lib, r);
    if (same(plain, b)) held++; else moved.push(`${lib.repo}, ${how}: ${plain.path}:${plain.lines[0]} became ${b.path}:${b.lines[0]} for ${r}`);
  }
}
console.log(`${libraries.length} projects. Same answer however it's asked: ${held}/${asked}. Quotes on the line they claim: ${placed}/${quotes}.`);
for (const line of [...moved, ...misplaced].slice(0, 20)) console.log(`  ${line}`);
if (process.argv.includes("--check") && (moved.length || misplaced.length)) process.exitCode = 1;
