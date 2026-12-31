/**
 * How good is the second look? Every answer here was settled by a person before any model saw it.
 *
 *   cd web && JEV_API_KEY=... npx tsx ../eval/second-look/measure.ts           Jev
 *   cd web && JEV_URL=http://localhost:8000/v1/systemone npx tsx ../eval/second-look/measure.ts    any open model of the same shape
 *
 * It asks through `toAsk`, so these are the questions people get. Prints a line of JSON last, for the daily run.
 */
import { readFileSync } from "node:fs";
import { decide, jevFrom, JEV_MODEL } from "../../web/src/lib/jev";
import type { PullFile } from "../../web/src/lib/pr-review";
import { toAsk } from "../../web/src/lib/second-look";

type Cases = { comment: Record<"yes" | "no", Array<[string, string]>>; hides: Record<"yes" | "no", string[]>; unrelated: { about: string } & Record<"yes" | "no", Array<[string, string]>> };
const cases = JSON.parse(readFileSync(new URL("./cases.json", import.meta.url), "utf8")) as Cases;
const jev = jevFrom(process.env);
if (!jev) { console.error("Set JEV_API_KEY, or JEV_URL for an open model."); process.exit(2); }

const file = (filename: string, body: string): PullFile => ({ filename, status: "modified", patch: `@@ -1 +1,20 @@\n${body}`, additions: 0, deletions: 0 });
const plus = (t: string) => t.split("\n").map((l) => `+${l}`).join("\n");
/** The code's own language decides how a comment starts. */
const inJs = (code: string) => /[;{]\s*$|:=|\bconst\b/.test(code);
const change: { [K in "comment" | "hides" | "unrelated"]: (c: never) => { files: PullFile[]; said: string } } = {
  comment: ([words, code]: [string, string]) => { const js = inJs(code); return { files: [file(js ? "a.js" : "a.py", plus(`${js ? "//" : "#"} ${words}\n${code}`))], said: "" }; },
  hides: (code: string) => ({ files: [file(code.startsWith("}") ? "a.js" : "a.py", plus(`work();\n${code}`))], said: "" }),
  // Only one file can be asked about when the other isn't code, so the case always sits beside a second hunk.
  unrelated: ([path, body]: [string, string]) => ({ files: [file(path.replace(/^docs\//, "pages/").replace(/\.(?:md|cfg)$/, "$&.py"), body), file("src/http/headers.py", "+x = 1")], said: cases.unrelated.about }),
};
const score: Record<string, { caught: number; of: number; wrong: number; ofGood: number; near: number }> = {};
for (const kind of ["comment", "hides", "unrelated"] as const) {
  const s = (score[kind] = { caught: 0, of: 0, wrong: 0, ofGood: 0, near: 0 });
  for (const truth of ["yes", "no"] as const) for (const c of cases[kind][truth]) {
    const { files, said } = change[kind](c as never), q = toAsk(files, said).find((a) => a.kind === kind);
    if (!q) throw new Error(`Never asked: ${kind} ${JSON.stringify(c)}`);
    const a = (await decide(jev, "Each question carries the piece of a pull request it is about.", { q: q.q })).q, p = a?.type === "noul" ? a.noul : NaN;
    if (truth === "yes") { s.of++; if (p >= 0.7) s.caught++; } else { s.ofGood++; if (p >= 0.7) { s.wrong++; console.log(`  flagged good work (${p.toFixed(2)}): ${kind} ${JSON.stringify(c)}`); } }
    s.near += (p - Number(truth === "yes")) ** 2;
  }
  console.log(`${kind.padEnd(10)} caught ${s.caught} of ${s.of}, flagged ${s.wrong} of ${s.ofGood} that were fine, Brier ${(s.near / (s.of + s.ofGood)).toFixed(3)}`);
}
console.log(JSON.stringify({ date: new Date().toISOString().slice(0, 10), model: jev.model ?? (jev.url ? new URL(jev.url).host : JEV_MODEL), score }));
