#!/usr/bin/env node
/**
 * Release gate: does this deployment's promise match its storage?
 *
 *   node scripts/release-gate.mjs <baseUrl> [demo|product]
 *
 * `product` blocks promotion unless storage is durable, the database answered,
 * and the server classifies itself as product. `demo` blocks promotion unless
 * the host *behaves* like a read-only seeded demo: it says so on the page
 * and refuses both visitor imports and model keys. Exit code 1 means do not promote.
 */

export function evaluateHealth(health, expect) {
  const failures = [];
  if (!health || typeof health !== "object") return ["Health endpoint returned no JSON."];
  const posture = health.deployment;
  if (!posture || (posture.mode !== "demo" && posture.mode !== "product")) {
    failures.push("Health does not report a deployment mode; the server cannot be held to a promise.");
    return failures;
  }
  const durable = health.storage?.durable === true;
  const reachable = health.databaseReachable === true;
  if (posture.mode === "product" && (!durable || !reachable)) {
    failures.push("Server claims product mode without durable, reachable storage.");
  }
  if (posture.mode === "demo") {
    if (posture.customSources !== false) failures.push("Demo host advertises visitor source mutations.");
    if (posture.visitorKeys !== false) failures.push("Demo host advertises visitor model keys.");
    if (posture.temporaryImports !== false) failures.push("Demo host advertises temporary visitor imports.");
  }
  if (expect === "product") {
    if (posture.mode !== "product") failures.push(`Expected product mode, host is ${posture.mode} (${(posture.reasons ?? []).join(", ")}).`);
    if (!durable) failures.push("Product release requires durable storage.");
    if (!reachable) failures.push("Product release requires a reachable database.");
  }
  if (expect === "demo" && posture.mode !== "demo") {
    failures.push("Expected the public host to stay in demo mode.");
  }
  return failures;
}

/**
 * A demo host must say so where visitors use it. Since the landing page took
 * "/" and the console moved to "/lab", the demo banner lives on /lab.
 */
export async function demoDisclosureFailures(base, fetchText) {
  const html = await fetchText(`${base}/lab`);
  return html.includes("Interactive demo") ? [] : ["Demo host does not tell visitors it is a demo."];
}

/** Vercel previews sit behind Deployment Protection; a bypass secret lets CI read them. */
function headers(extra = {}) {
  const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  return bypass ? { "x-vercel-protection-bypass": bypass, ...extra } : extra;
}

async function main() {
  const base = (process.argv[2] || process.env.RELEASE_GATE_URL || "").replace(/\/$/, "");
  const expect = process.argv[3] || process.env.RELEASE_GATE_EXPECT || "demo";
  if (!base) {
    console.error("usage: release-gate.mjs <baseUrl> [demo|product]");
    process.exit(2);
  }
  const report = { base, expect, checkedAt: new Date().toISOString(), failures: [] };
  let health = null;
  try {
    const res = await fetch(`${base}/api/health`, { headers: headers(), signal: AbortSignal.timeout(15000) });
    health = await res.json();
  } catch (err) {
    report.failures.push(`Health unreachable: ${err instanceof Error ? err.message : err}`);
  }
  report.failures.push(...evaluateHealth(health, expect));
  report.mode = health?.deployment?.mode ?? null;

  if (health?.deployment?.mode === "demo") {
    // Behavioural probes: the page and the API must agree with the health JSON.
    try {
      const fetchText = async (url) => (await fetch(url, { headers: headers(), signal: AbortSignal.timeout(15000) })).text();
      report.failures.push(...(await demoDisclosureFailures(base, fetchText)));
    } catch (err) {
      report.failures.push(`Lab page unreachable: ${err instanceof Error ? err.message : err}`);
    }
    try {
      const res = await fetch(`${base}/api/keys`, {
        method: "POST",
        headers: headers({ "content-type": "application/json" }),
        body: JSON.stringify({ openrouter: "sk-or-release-gate-probe" }),
        signal: AbortSignal.timeout(15000),
      });
      if (res.status !== 403) report.failures.push(`Demo accepted a visitor key (HTTP ${res.status}, expected 403).`);
      const response = await res.text();
      if (response.includes("sk-or-release-gate-probe")) report.failures.push("Key probe response echoed the key.");
      // Safe import capability probe: action=ingest without a URL must be rejected
      // BEFORE any import work. A broken guard yields 400 instead of 403, but
      // cannot fetch a remote source or write a document.
      const ingest = await fetch(`${base}/api/lab`, {
        method: "POST",
        headers: headers({ "content-type": "application/json" }),
        body: JSON.stringify({ action: "ingest" }),
        signal: AbortSignal.timeout(15000),
      });
      if (ingest.status !== 403) report.failures.push(`Demo did not refuse the import route (HTTP ${ingest.status}, expected 403).`);
    } catch (err) {
      report.failures.push(`Key probe failed: ${err instanceof Error ? err.message : err}`);
    }
  }

  report.verdict = report.failures.length ? "do-not-promote" : "promote";
  console.log(JSON.stringify(report, null, 2));
  process.exit(report.failures.length ? 1 : 0);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
