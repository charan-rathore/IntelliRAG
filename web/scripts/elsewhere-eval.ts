/**
 * Can a report alone say that its bug is in another project? Needs `gh`, signed in: npx tsx scripts/elsewhere-eval.ts
 * Takes closed issues that maintainers labelled as somebody else's bug, and issues from the same projects that a pull
 * request there closed. Half the projects were used while building, the other half only afterwards. Writes
 * eval/elsewhere/results.json. Takes about twenty minutes, because GitHub allows thirty searches a minute.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { asSearched, homeOf, sameError, stopsIn } from "../src/lib/elsewhere";

type Issue = { html_url: string; title: string; body: string | null; state_reason?: string; labels: Array<{ name: string }> };
const LABELS = ["upstream", '"upstream issue"', '"upstream bug"', '"third party"', '"third-party"', "external", '"external bug"', '"blocked: upstream"', '"needs upstream fix"'], KINDS = ["site-packages", "node_modules"], MOST = 8;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function search(q: string, n: number): Promise<Issue[]> { await wait(2_100); try { return (JSON.parse(execFileSync("gh", ["api", "-X", "GET", "search/issues", "-f", `q=${q}`, "-f", `per_page=${n}`, "-f", "sort=created"], { encoding: "utf8", maxBuffer: 1e9, stdio: ["ignore", "pipe", "ignore"] })) as { items: Issue[] }).items; } catch { return []; } }
const repoOf = (i: Issue) => i.html_url.split("/").slice(3, 5).join("/"), half = (r: string) => (BigInt(`0x${createHash("md5").update(r).digest("hex")}`) % 2n === 0n ? "building" : "held back");
const get = async (u: string) => { const r = await fetch(u); if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<unknown>; };
const few = (list: Issue[]) => { const n = new Map<string, number>(); return list.filter((i) => { const r = repoOf(i), c = n.get(r) ?? 0; n.set(r, c + 1); return c < MOST; }); };

async function main() {
  const at = "/tmp/elsewhere-cases.json";
  let cases: { there: Issue[]; here: Issue[] };
  if (existsSync(at)) cases = JSON.parse(readFileSync(at, "utf8")) as typeof cases;
  else {
    const there = new Map<string, Issue>(), here = new Map<string, Issue>();
    for (const l of LABELS) for (const k of KINDS) for (const i of await search(`is:issue is:closed label:${l} ${k} in:body`, 100)) if (i.state_reason !== "duplicate" && !/upstream sync|sync.*upstream|dependabot|renovate|bump /i.test(i.title)) there.set(i.html_url, i);
    const count = new Map<string, number>(); for (const i of there.values()) count.set(repoOf(i), (count.get(repoOf(i)) ?? 0) + 1);
    for (const [r, n] of [...count].sort((a, b) => b[1] - a[1]).slice(0, 70)) for (const k of KINDS) for (const i of await search(`repo:${r} is:issue is:closed reason:completed linked:pr ${k} in:body`, Math.min(100, Math.max(20, n * 2)))) if (!there.has(i.html_url) && !i.labels.some((l) => /upstream|third.?party|external|question|support|invalid|wontfix|duplicate/i.test(l.name))) here.set(i.html_url, i);
    cases = { there: [...there.values()], here: [...here.values()] }; writeFileSync(at, JSON.stringify(cases));
  }
  const out: Record<string, Record<string, number>> = {}, found: object[] = [];
  for (const [where, list] of Object.entries(cases)) for (const i of few(list)) {
    const repo = repoOf(i), row = (out[`${where}, ${half(repo)}`] ??= { issues: 0, withTrace: 0, stopsInAnother: 0, addressKnown: 0, sameErrorThere: 0 });
    row.issues!++;
    if (((i.body ?? "").match(/File "[^"\n]+", line \d+|\bat (?:[^\n(]*\()?[^\s()]+?\.[cm]?[jt]sx?:\d+/g) ?? []).length > 1) row.withTrace!++;
    const stop = stopsIn(i.body, repo, []); if (!stop) continue;
    const home = await homeOf(stop, get).catch(() => null); if (home?.toLowerCase() === repo.toLowerCase()) continue; // itself, installed
    row.stopsInAnother!++; if (!home) continue; row.addressKnown!++;
    if (!stop.error || !asSearched(stop.error).includes(" ")) continue;
    const same = (await search(`repo:${home} is:issue ${asSearched(stop.error)}`, 10)).filter((s) => sameError(stop.error!, `${s.title}\n${s.body ?? ""}`)).slice(0, 3);
    if (same.length) { row.sameErrorThere!++; found.push({ issue: i.html_url, title: i.title, where, half: half(repo), stopsIn: home, same: same.map((s) => `${s.html_url} ${s.title}`) }); }
  }
  writeFileSync(new URL("../../eval/elsewhere/results.json", import.meta.url), `${JSON.stringify({ counts: out, found }, null, 1)}\n`);
  console.table(out);
}
void main();
