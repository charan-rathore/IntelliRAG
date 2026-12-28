/**
 * Does search by meaning close the gap on real issue titles? (issue #288)
 *
 * Every other eval on these titles runs without a model. This one gives the
 * same questions and passages to the local embedder and a cross-encoder, and
 * asks two things: how high does the right passage rank, and what does the
 * whole pipeline then show?
 *
 *   npx tsx scripts/titles-bench.ts        (needs Hugging Face; run by semantic-bench.yml)
 *
 * p-queue and node-redis are for choosing. chokidar and commander.js are for
 * reporting: pick nothing from their rows.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { rowsFor } from "../src/lib/landing-desk";
import { retrieveFromRows } from "../src/lib/rag/retrieve-core";
import { LOCAL_EMBED_MODEL, localEmbed } from "../src/lib/rag/local-embed.server";
import { crossScores } from "./cross-encoder";
import { reportBenchFailure } from "./bench-models.mjs";

for (const event of ["uncaughtException", "unhandledRejection"] as const) {
  process.on(event, (error) => process.exit(reportBenchFailure(error)));
}

type Q = { repo: string; question: string; answer: string[] | null };
/** Compare words, not markdown. */
const plain = (s: string) => s.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/[`*_]/g, "").replace(/\s+/g, " ").toLowerCase();

for (const [set, use] of [["real-questions", "choose here"], ["plain-search", "report only"]] as const) {
  const dir = resolve(import.meta.dirname, "../../eval", set);
  const data = JSON.parse(readFileSync(resolve(dir, "dataset.json"), "utf8")) as { sources: Record<string, { file: string }>; questions: Q[] };
  const ranks: Record<string, number[]> = {};
  const shown: Record<string, { right: number; no: number; silent: number; wrong: number }> = {};

  for (const [repo, src] of Object.entries(data.sources)) {
    const { rows } = rowsFor(readFileSync(resolve(dir, src.file), "utf8"));
    const docs = await localEmbed(rows.map((r) => `${r.chunk.heading ?? ""}\n${r.chunk.text}`), "document");
    const withVectors = rows.map((r, i) => ({ ...r, chunk: { ...r.chunk, embedding: JSON.stringify(Array.from(docs[i]!)), embedding_model: LOCAL_EMBED_MODEL } }));

    for (const q of data.questions.filter((x) => x.repo === repo)) {
      const isRight = (t: string) => Boolean(q.answer?.some((a) => plain(t).includes(plain(a))));
      const [qv] = await localEmbed([q.question], "query");
      const run = (mode: "keyword" | "hybrid") =>
        retrieveFromRows({
          query: q.question, queryVector: mode === "hybrid" ? Array.from(qv!) : null, mode, topK: 8,
          embeddingModel: mode === "hybrid" ? LOCAL_EMBED_MODEL : null, rows: mode === "hybrid" ? withVectors : rows,
          corpusScope: { kind: "corpus", corpusId: "desk" },
          storage: { backend: "ephemeral", durable: false, denseAvailable: mode === "hybrid", warning: null },
        });
      const now = run("keyword"), hybrid = run("hybrid");
      for (const [name, r] of [["now", now], ["with meaning", hybrid]] as const) {
        const tally = (shown[name] ??= { right: 0, no: 0, silent: 0, wrong: 0 });
        const kept = r.evidence === "insufficient" ? [] : r.candidates.filter((c) => c.usedInContext).map((c) => c.text);
        if (!kept.length) tally[q.answer ? "silent" : "no"]++;
        else tally[kept.some(isRight) ? "right" : "wrong"]++;
      }
      if (!q.answer) continue;

      const dense = rows.map((r, i) => ({ text: r.chunk.text, s: docs[i]!.reduce((a, x, j) => a + x * qv![j]!, 0) })).sort((a, b) => b.s - a.s);
      const ce = await crossScores(q.question, rows.map((r) => r.chunk.text));
      const cross = rows.map((r, i) => ({ text: r.chunk.text, s: ce[i]! })).sort((a, b) => b.s - a.s);
      for (const [name, list] of [["now", now.candidates], ["with meaning", hybrid.candidates], ["meaning only", dense], ["cross-encoder", cross]] as const) {
        const at = list.findIndex((c) => isRight(c.text));
        (ranks[name] ??= []).push(at < 0 ? Infinity : at + 1);
      }
    }
  }

  const covered = data.questions.filter((q) => q.answer).length;
  console.log(`\n#### ${set}: ${data.questions.length} titles, ${covered} answered by the docs (${use})\n`);
  console.log("| Where the right passage ranks | First | Top 3 | Top 5 |\n|---|---:|---:|---:|");
  for (const [name, r] of Object.entries(ranks)) console.log(`| ${name} | ${[1, 3, 5].map((k) => r.filter((x) => x <= k).length).join(" | ")} |`);
  console.log("\n| What the reader sees | Right passage | Rightly said no | Wrongly said no | Wrong passage |\n|---|---:|---:|---:|---:|");
  for (const [name, t] of Object.entries(shown)) console.log(`| ${name} | ${t.right} / ${covered} | ${t.no} / ${data.questions.length - covered} | ${t.silent} | ${t.wrong} |`);
}
