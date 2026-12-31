/** What to work on, for an agent helping somebody contribute. The same finder as /issues, on this machine's own GitHub allowance. */
import { freeOf } from "../../web/src/lib/rag/issue-worth";
import { scoutRepository, type ScoutResult } from "../../web/src/lib/rag/issue-scout-run";

const under = (title: string, lines: string[]) => (lines.length ? `${title}\n${lines.map((l) => `  - ${l}`).join("\n")}` : "");
export async function findIssue(input: { repo: string; likes?: string; user?: string; first?: boolean }) {
  // Without the project's code, files are suggested by name. Whoever called this has the code, or can get it.
  const r: ScoutResult = await scoutRepository({ ...input, limit: 5, token: process.env.GITHUB_TOKEN?.trim() || undefined }, { last: true, fromCode: async () => null });
  const about = (p: ScoutResult["picks"][number], a: "fit" | "work") => p.reasons.filter((x) => x.about === a).map((x) => x.text);
  const text = [
    `${r.repo}: read ${r.considered} open issues. ${r.alreadyBeingFixed} already have a pull request open.`,
    r.welcome ? `How it treats pull requests from outside: ${r.welcome.say}` : "",
    ...r.picks.map((p) => [`${p.pickable ? "FREE" : "NOT FREE"}: #${p.number} ${p.title}\n${p.url}`, under("Can they take it?", freeOf(p).why), under("Does it matter?", p.matters), under("Does it suit them?", about(p, "fit")), under("What the work is like", about(p, "work")), under("Files to open first", p.leads.map((l) => `${l.path} (${l.why})`))].filter(Boolean).join("\n")),
    ...r.notes.filter((n) => !/files are suggested by name only/.test(n)),
    "Let the person choose. Then help them reproduce it and read the code themselves before anybody writes a fix.",
  ].filter(Boolean).join("\n\n");
  return { text, data: { repo: r.repo, welcome: r.welcome, testCommand: r.testCommand, picks: r.picks.map(({ guide: _g, ...p }) => p), notes: r.notes } };
}
