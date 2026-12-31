/** What to work on, for an agent helping somebody contribute. The same finder as /issues, on this machine's own GitHub allowance. */
import { jevFrom } from "../../web/src/lib/jev";
import { scoutText } from "../../web/src/lib/rag/scout-text";
import { scoutRepository, type ScoutResult } from "../../web/src/lib/rag/issue-scout-run";

export async function findIssue(input: { repo: string; likes?: string; user?: string; first?: boolean }) {
  // Without the project's code, files are suggested by name. Whoever called this has the code, or can get it.
  const r: ScoutResult = await scoutRepository({ ...input, limit: 5, token: process.env.GITHUB_TOKEN?.trim() || undefined, jev: jevFrom(process.env) }, { last: true, fromCode: async () => null });
  const text = scoutText(r);
  return { text, data: { repo: r.repo, welcome: r.welcome, testCommand: r.testCommand, picks: r.picks.map(({ guide: _g, ...p }) => p), notes: r.notes } };
}
