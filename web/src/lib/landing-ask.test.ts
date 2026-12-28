import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import { HERO_RUNS, REAL_QUESTIONS } from "../components/landing/hero-data";
import { askDocument, windowOn } from "./landing-ask";

const file = (p: string) => readFileSync(resolve(import.meta.dirname, p), "utf8");
const lease = file("fixtures/sample-rental-agreement.md").trim();
const said = (source: string, q: string) => askDocument(source, q).quotes.map((x) => x.text).join(" ");

test("the hero serves the same READMEs the evals run on", () => {
  assert.equal(file("../../public/sources/p-queue.md"), file("../../../eval/repo-support/fixtures/p-queue.md"));
  assert.equal(file("../../public/sources/node-redis.md"), file("../../../eval/repo-support/fixtures/node-redis-README.md"));
});
for (const run of HERO_RUNS) test(`the hero shows what the engine says: ${run.question}`, () => {
  const source = file(`../../public/sources/${run.repo}.md`), r = askDocument(source, run.question);
  assert.deepEqual({ outcome: r.outcome, quotes: r.quotes, absent: r.absent }, { outcome: run.outcome, quotes: run.quotes, absent: run.absent });
  assert.deepEqual(windowOn(source, r.quotes), run.view);
  if (r.outcome === "found") assert.ok(run.view.some((l) => l.hit), "a quote has a line to point at");
  for (const l of run.view) assert.equal(source.split("\n")[l.n - 1], l.text);
});

// Visitors can drop in any file, so it has to hold on something that isn't a README.
for (const [q, want] of [
  ["Can I get a dog?", /A dog is allowed only/], ["How much is the rent?", /£1,150/], ["When do I get my deposit back?", /within 10 days/],
  ["Can I leave early?", /2 months' notice/], ["Who pays for water?", /landlord pays for water/], ["What if the heating breaks?", /fixes the heating/],
] as const) test(`own file, finds: ${q}`, () => assert.match(said(lease, q), want));
for (const q of ["Can I park my car?", "Does the flat have a gym?", "Can I sublet on Airbnb?"]) test(`own file, says no: ${q}`, () => assert.equal(askDocument(lease, q).outcome, "refused"));
test("the published score matches the reader on every pinned issue title", () => {
  type Result = { answer: string[] | null; readerRight: boolean };
  const scored = JSON.parse(file("../../../eval/real-questions/results.json")) as Record<string, { results: Result[] }>;
  const all = Object.values(scored).flatMap((s) => s.results);
  assert.ok(all.every((r) => typeof r.readerRight === "boolean"));
  const correct = all.filter((r) => r.readerRight);
  const quoted = correct.filter((r) => r.answer).length;
  assert.deepEqual(REAL_QUESTIONS, { n: all.length, quoted, refused: correct.length - quoted });
});

test("how do I install it is answered with the command itself", () => {
  const doc = "# Tool\n\nInstall with care.\n\n## Usage\n\n```js\nrun()\n```\n\n## Installation\n\n```sh\n$ npm install tool\n```\n";
  for (const q of ["how do i install it?", "How to install tool"]) assert.deepEqual(askDocument(doc, q).quotes, [{ heading: "Installation", text: "npm install tool" }], q);
});
test("a question about something else is refused, not matched on one shared word", () => {
  const doc = "# Queue\n\nA real world queue.\n\n## Pause\n\nCall pause() to stop the queue from starting tasks.\n";
  assert.equal(askDocument(doc, "who won the world cup").outcome, "refused");
});
test("what is it, and what does it do, are answered by the README's opening sentence", () => {
  const badge = "[![npm](https://img.shields.io/npm/v/x.svg)](https://npmjs.com/x)";
  const docs: Array<[string, string, string]> = [
    ["plain", `# tool\n\n${badge}\n\nA small thing that does one job. It is fast.\n\n## Install\n\nRun it.\n`, "A small thing that does one job."],
    ["tagline", `# 🐨 Tool\n\n> Elegant console wrapper\n\n${badge}\n\n## Why?\n\nEasy.\n`, "Elegant console wrapper"],
    ["html", `<p align="center">\n  <a href="https://t.dev"><img alt="Tool" src="l.svg"></a>\n</p>\n\n<p align="center">\n  A framework for quick interfaces.\n</p>\n\n<div align="center"><a href="a">Docs site</a> · <a href="b">Issue tracker</a></div>\n`, "A framework for quick interfaces."],
    ["credits first", `# tool\n\n<sup>**Social Media Photo by [Ann](https://a.b) on [Unsplash](https://u.s)**</sup>\n\n[l]:https://x.y/z\n\nParses circular JSON without loss.\n`, "Parses circular JSON without loss."],
  ];
  for (const [name, doc, want] of docs)
    for (const q of ["what does it do?", "What is this repo about?", "what is tool?", "what's tool"]) {
      const r = askDocument(doc, q, "someone/tool");
      assert.deepEqual(r.quotes, [{ heading: null, text: want }], `${name}: ${q}`);
      assert.ok(windowOn(doc, r.quotes).some((l) => l.hit), `${name} has a line to point at`);
    }
  assert.equal(askDocument(docs[0]![1], "what is kubernetes?", "someone/tool").outcome, "refused");
});
const pkg = [
  "# tool", "", "Does one job well.", "", "## Usage", "", "```sh", "npm install tool", "```", "", "```js", "import {", "  run,", "} from \"tool\";", "", "// start", "run(1);", "```", "",
  "Requires Node.js >= 18.", "", "## Contributing", "", "Please open an issue first, then a pull request.", "", "## License", "", "MIT \u00a9 [Ann Lee](https://a.b)", "",
].join("\n");
for (const [q, want] of [
  ["Is it free?", ["MIT \u00a9 Ann Lee"]], ["what license is it?", ["MIT \u00a9 Ann Lee"]], ["who made this?", ["MIT \u00a9 Ann Lee"]],
  ["how do i use it?", ["run(1);", "import { run, } from \"tool\";"]], ["show me an example", ["run(1);", "import { run, } from \"tool\";"]],
  ["what node version do I need?", ["Requires Node.js >= 18."]], ["how can I contribute?", ["Please open an issue first, then a pull request."]],
] as const) test(`the usual questions are quoted from their usual place: ${q}`, () => {
  const r = askDocument(pkg, q, "ann/tool");
  assert.deepEqual(r.quotes.map((x) => x.text), want);
  assert.ok(windowOn(pkg, r.quotes).some((l) => l.hit), "the line is marked");
});
test("a usual question the README doesn't answer is refused, not guessed", () => {
  const bare = "# tool\n\nDoes one job well. It is made of small parts and works on any node in the tree.\n";
  for (const q of ["who made this?", "what node version do i need?", "is it free?", "how do i contribute?"]) assert.equal(askDocument(bare, q, "ann/tool").outcome, "refused", q);
});

test("the homepage and local files reject the same partial versions as repo search", () => {
  const doc = "# Tool\n\n## Python support\n\nThis tool supports Python 3.13.10 on Windows and Linux.";
  for (const name of [undefined, "org/tool"]) {
    for (const v of ["3.1", "3.13.1", "13.10"]) {
      const answer = askDocument(doc, `Does it support Python ${v}?`, name);
      assert.equal(answer.outcome, "refused", v);
      assert.deepEqual(answer.absent, [v]);
      assert.deepEqual(answer.quotes, []);
    }
    for (const v of ["3.13", "3.13.10"]) {
      assert.equal(askDocument(doc, `Does it support Python ${v}?`, name).outcome, "found");
    }
  }
});
