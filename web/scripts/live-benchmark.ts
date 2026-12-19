/**
 * Keyless daily live-source benchmark.
 *
 * Runs the plain-fetch path (the Firecrawl fallback: no key, no spend) against
 * a fixed set of real pages, ingests them into a scratch database, and reports
 * three things that can regress without anyone noticing:
 *
 *   1. extraction  - did the page's text arrive complete and in order
 *   2. retrieval   - does a question with a known answer reach the passage
 *                    that answers it
 *   3. refusal     - is a question the sources do not answer refused, rather
 *                    than answered from somewhere else
 *
 * Each run writes scripts/live-benchmark/results/<date>.json, refreshes
 * latest.json, and appends one line to history.csv, so a regression reads as a
 * change against yesterday rather than as an absolute number.
 *
 * Run: npx tsx scripts/live-benchmark.ts
 */
import { mkdtempSync, readFileSync, writeFileSync, existsSync, mkdirSync, appendFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// A scratch database per run, the same isolation the tests use, so a benchmark
// never touches a real corpus.
const benchDir = mkdtempSync(join(tmpdir(), "intellirag-benchmark-"));
(globalThis as { __intelliragPgliteTestDir?: string }).__intelliragPgliteTestDir = benchDir;

const here = dirname(fileURLToPath(import.meta.url));
const fixturePath = resolve(here, "live-benchmark/sources.json");
const resultsDir = resolve(here, "live-benchmark/results");

type Fixture = {
  id: string;
  url: string;
  markers: string[];
  question: string;
  answerPhrase: string;
};
type Fixtures = { version: number; sources: Fixture[]; unanswerable: string[] };

type SourceResult = {
  id: string;
  url: string;
  fetched: boolean;
  via: string | null;
  chars: number;
  missingMarkers: string[];
  orderOk: boolean;
  extractionOk: boolean;
  ingested: boolean;
  chunks: number;
  retrievalRank: number | null;
  retrievalHit: boolean;
  error?: string;
};

type RunResult = {
  schema: 1;
  ranAt: string;
  mode: "plain-fetch";
  keyless: true;
  sources: SourceResult[];
  unanswerable: Array<{ question: string; gate: string; refused: boolean }>;
  summary: {
    sources: number;
    extractionOk: number;
    retrievalHit: number;
    refused: number;
    unanswerableAsked: number;
    allGreen: boolean;
  };
};

function markersInOrder(body: string, markers: string[]): { missing: string[]; orderOk: boolean } {
  const positions = markers.map((marker) => body.indexOf(marker));
  const missing = markers.filter((_, i) => positions[i] < 0);
  const present = positions.filter((p) => p >= 0);
  const orderOk = present.every((p, i) => i === 0 || p > present[i - 1]);
  return { missing, orderOk };
}

async function main() {
  const fixtures = JSON.parse(readFileSync(fixturePath, "utf8")) as Fixtures;
  const { fetchWebPage, ingestText } = await import("../src/lib/rag/ingest.server.ts");
  const { retrieve } = await import("../src/lib/rag/retrieve.server.ts");

  const results: SourceResult[] = [];
  for (const fixture of fixtures.sources) {
    const row: SourceResult = {
      id: fixture.id,
      url: fixture.url,
      fetched: false,
      via: null,
      chars: 0,
      missingMarkers: fixture.markers.slice(),
      orderOk: false,
      extractionOk: false,
      ingested: false,
      chunks: 0,
      retrievalRank: null,
      retrievalHit: false,
    };
    try {
      // An empty env is the keyless path: no Firecrawl config, plain fetch.
      const page = await fetchWebPage(fixture.url, {});
      row.fetched = true;
      row.via = page.via;
      row.chars = page.body.length;
      const { missing, orderOk } = markersInOrder(page.body, fixture.markers);
      row.missingMarkers = missing;
      row.orderOk = orderOk;
      row.extractionOk = missing.length === 0 && orderOk;
      const doc = await ingestText({
        title: fixture.id,
        body: page.body,
        sourceType: "url",
        sourceUri: fixture.url,
      });
      row.ingested = true;
      row.chunks = doc.chunkCount;
    } catch (error) {
      row.error = error instanceof Error ? error.message : String(error);
    }
    results.push(row);
  }

  // Retrieval: the passage that answers the question has to reach the top 5.
  for (const [index, fixture] of fixtures.sources.entries()) {
    const row = results[index];
    if (!row.ingested) continue;
    try {
      const found = await retrieve({
        query: fixture.question,
        queryVector: null,
        mode: "keyword",
        topK: 5,
        embeddingModel: null,
        corpus: "all",
      });
      const rank = found.chunks.findIndex((chunk) => chunk.text.includes(fixture.answerPhrase));
      row.retrievalRank = rank >= 0 ? rank + 1 : null;
      row.retrievalHit = rank >= 0;
    } catch (error) {
      row.error = row.error ?? (error instanceof Error ? error.message : String(error));
    }
  }

  // Refusal: a question these sources do not answer must not find evidence.
  const unanswerable: RunResult["unanswerable"] = [];
  for (const question of fixtures.unanswerable) {
    try {
      const found = await retrieve({
        query: question,
        queryVector: null,
        mode: "keyword",
        topK: 5,
        embeddingModel: null,
        corpus: "all",
      });
      const gate = String(found.evidenceGate?.kind ?? found.evidence ?? "unknown");
      unanswerable.push({ question, gate, refused: gate !== "positive" });
    } catch (error) {
      unanswerable.push({ question, gate: `error: ${error instanceof Error ? error.message : String(error)}`, refused: false });
    }
  }

  const summary = {
    sources: results.length,
    extractionOk: results.filter((r) => r.extractionOk).length,
    retrievalHit: results.filter((r) => r.retrievalHit).length,
    refused: unanswerable.filter((u) => u.refused).length,
    unanswerableAsked: unanswerable.length,
    allGreen: false,
  };
  summary.allGreen =
    summary.extractionOk === summary.sources &&
    summary.retrievalHit === summary.sources &&
    summary.refused === summary.unanswerableAsked;

  const run: RunResult = {
    schema: 1,
    ranAt: new Date().toISOString(),
    mode: "plain-fetch",
    keyless: true,
    sources: results,
    unanswerable,
    summary,
  };

  mkdirSync(resultsDir, { recursive: true });
  const day = run.ranAt.slice(0, 10);
  const dayPath = join(resultsDir, `${day}.json`);
  writeFileSync(dayPath, `${JSON.stringify(run, null, 2)}\n`);
  const latestPath = join(resultsDir, "latest.json");
  const previous = existsSync(latestPath) ? (JSON.parse(readFileSync(latestPath, "utf8")) as RunResult) : null;
  writeFileSync(latestPath, `${JSON.stringify(run, null, 2)}\n`);
  const historyPath = join(resultsDir, "history.csv");
  if (!existsSync(historyPath)) {
    writeFileSync(historyPath, "date,sources,extraction_ok,retrieval_hit,refused,unanswerable,all_green\n");
  }
  appendFileSync(
    historyPath,
    [day, summary.sources, summary.extractionOk, summary.retrievalHit, summary.refused, summary.unanswerableAsked, summary.allGreen ? "yes" : "no"].join(",") + "\n",
  );

  console.log(`live-source benchmark (plain fetch, no key) ${run.ranAt}`);
  console.log("id                      fetch  chars   extract  chunks  rank  refused?");
  for (const row of results) {
    console.log(
      [
        row.id.padEnd(23),
        (row.fetched ? "ok" : "FAIL").padEnd(6),
        String(row.chars).padEnd(7),
        (row.extractionOk ? "ok" : `miss:${row.missingMarkers.join("|") || "order"}`).padEnd(8),
        String(row.chunks).padEnd(7),
        (row.retrievalRank ? `#${row.retrievalRank}` : "-").padEnd(5),
        row.error ? `error: ${row.error}` : "",
      ].join(" "),
    );
  }
  for (const u of unanswerable) {
    console.log(`unanswerable gate=${u.gate} refused=${u.refused} :: ${u.question}`);
  }
  console.log(
    `summary: extraction ${summary.extractionOk}/${summary.sources}, retrieval ${summary.retrievalHit}/${summary.sources}, refusal ${summary.refused}/${summary.unanswerableAsked}`,
  );

  if (previous) {
    const changes: string[] = [];
    for (const row of results) {
      const before = previous.sources.find((s) => s.id === row.id);
      if (!before) {
        changes.push(`${row.id}: new source`);
        continue;
      }
      if (before.extractionOk !== row.extractionOk) changes.push(`${row.id}: extraction ${before.extractionOk ? "ok" : "fail"} -> ${row.extractionOk ? "ok" : "fail"}`);
      if (before.retrievalHit !== row.retrievalHit) changes.push(`${row.id}: retrieval ${before.retrievalHit ? "hit" : "miss"} -> ${row.retrievalHit ? "hit" : "miss"}`);
      if (before.chars > 0 && Math.abs(row.chars - before.chars) / before.chars > 0.2) {
        changes.push(`${row.id}: length ${before.chars} -> ${row.chars} (${Math.round(((row.chars - before.chars) / before.chars) * 100)}%)`);
      }
    }
    for (const u of unanswerable) {
      const before = previous.unanswerable.find((p) => p.question === u.question);
      if (before && before.refused !== u.refused) changes.push(`refusal ${before.refused ? "ok" : "fail"} -> ${u.refused ? "ok" : "fail"}: ${u.question}`);
    }
    console.log(changes.length ? `changes vs previous run (${previous.ranAt}):\n- ${changes.join("\n- ")}` : `no change vs previous run (${previous.ranAt})`);
  } else {
    console.log("baseline run: no previous result to compare against");
  }
  process.exit(0);
}

main().catch((error) => {
  console.error("benchmark failed:", error);
  process.exit(1);
});
