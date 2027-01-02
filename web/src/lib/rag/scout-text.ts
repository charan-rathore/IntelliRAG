/** What the finder found, as an agent reads it. */
import { freeOf } from "./issue-worth";
import { fitSays } from "./jev-fit";
import type { ScoutResult } from "./issue-scout-run";

const under = (title: string, lines: string[]) => (lines.length ? `${title}\n${lines.map((l) => `  - ${l}`).join("\n")}` : "");
export function scoutText(r: ScoutResult): string {
  const about = (p: ScoutResult["picks"][number], a: "fit" | "work") => p.reasons.filter((x) => x.about === a).map((x) => x.text);
  const text = [
    `${r.repo}: read ${r.considered} open issues. ${r.alreadyBeingFixed} already have a pull request open.`,
    r.welcome ? `How it treats pull requests from outside: ${r.welcome.say}` : "",
    ...r.picks.map((p) => [`${p.pickable ? "FREE" : "NOT FREE"}: #${p.number} ${p.title}\n${p.url}`, under("Can they take it?", freeOf(p).why), under("Does it matter?", p.matters), under("Does it suit them?", about(p, "fit")), under("Second opinion from a decision model, a guess", p.fit ? fitSays(p.fit) : []), under("What the work is like", about(p, "work")), under("Where its error stops", p.stop ? [`In ${p.stop.name}, another project: ${p.stop.file}, line ${p.stop.line}. The bug may be there, or this project may be calling it wrong. Check before changing anything here.`] : []), under("Files to open first", p.leads.map((l) => `${l.path} (${l.why})`))].filter(Boolean).join("\n")),
    ...r.notes.filter((n) => !/files are suggested by name only/.test(n)),
    "Let the person choose. Then help them reproduce it and read the code themselves before anybody writes a fix.",
  ].filter(Boolean).join("\n\n");
  return text;
}
