/**
 * What happens to strangers here, for one project or a few side by side. Someone deciding where to spend a weekend
 * needs a count, and a model can't give one from memory: it is what became of every pull request sent in a stretch of
 * time. It also answers the commonest reason people give up, "I asked and nobody replied": whether silence means
 * anything in that project, and whether its own guide says to wait.
 */
import { calm } from "../calm";
import { type Claiming, claimingOf, type Gate, gateOf } from "../contributing-facts";
import { repoFrom } from "../landing-repo";
import { fileText, githubApi, GithubApiError } from "./github";
import { readRecord } from "./issue-scout-run";
import { answerOf, landedByHand, type Welcome } from "./welcome";

/** Each project takes two of GitHub's searches, and it allows ten a minute without a key. */
export const MOST_PROJECTS = 3;
const GUIDES = ["CONTRIBUTING.md", ".github/CONTRIBUTING.md", "docs/CONTRIBUTING.md", "CONTRIBUTING.rst", "CONTRIBUTING_GUIDELINES.md"];

export type Treats = { repo: string; archived: boolean; welcome: Welcome | null; gate: Gate | null; claiming: Claiming; guide: string | null };
const kept = new Map<string, { at: number; read: Promise<Treats> }>(), KEEP_MS = 6 * 3_600_000, KEEP = 200;

/** Read once and kept for six hours: a count over three months doesn't move in an afternoon. */
export function treatmentOf(repo: string, token?: string): Promise<Treats> {
  const key = repo.toLowerCase(), was = kept.get(key);
  if (was && Date.now() - was.at < KEEP_MS) return was.read;
  const read = readTreatment(repo, token); kept.delete(key); kept.set(key, { at: Date.now(), read });
  read.catch(() => { if (kept.get(key)?.read === read) kept.delete(key); });
  for (const old of kept.keys()) { if (kept.size <= KEEP) break; kept.delete(old); }
  return read;
}
async function readTreatment(repo: string, token?: string): Promise<Treats> {
  const [owner, name] = repo.split("/") as [string, string];
  // The token could open more than the public can, so nothing else is read until GitHub calls it public.
  const about = await githubApi<{ private?: boolean; visibility?: string; archived?: boolean; full_name?: string }>(`/repos/${owner}/${name}`, token);
  if (about.private !== false || (about.visibility && about.visibility !== "public")) throw new GithubApiError(404, repo);
  const [record, ...texts] = await Promise.all([about.archived ? null : readRecord(owner, name, token), ...GUIDES.map((p) => fileText(owner, name, "HEAD", p))]);
  let welcome = record;
  if (welcome && welcome.merged / welcome.outside < 0.1) {
    const commits = await githubApi<Array<{ commit: { message: string } }>>(`/repos/${owner}/${name}/commits?per_page=100`, token).catch(() => []);
    welcome = landedByHand(welcome, commits.map((c) => c.commit.message));
  }
  const docs = GUIDES.flatMap((path, i) => (texts[i] ? [{ path, text: calm(texts[i]!) }] : []));
  return { repo: about.full_name ?? repo, archived: about.archived === true, welcome, gate: gateOf(docs), claiming: claimingOf(docs), guide: docs[0]?.path ?? null };
}

/** What to do when nobody has answered: the project's own rule if it has one, or else what silence has meant there. */
export function ifNobodyAnswers(t: Treats): string {
  const rule = t.gate ?? t.claiming.rules[0], from = (path: string) => `${path} says: "${rule!.text.replace(/[*`]/g, "")}"`, r = t.welcome?.record;
  if (t.archived) return "Nobody can merge a change here any more. Look for the project that replaced it.";
  if (t.gate?.kind === "shut") return `Don't send one. ${from(t.gate.path)}`;
  if (rule) return `Read its rule before going ahead without an answer. ${from(rule.path)}`;
  const mostly = r && r.waiting > r.judged / 2, silent = !r ? "" : mostly ? `Silence is the usual thing here, not a no: ${r.waiting} of ${r.judged} are still waiting. ` : r.waiting >= r.judged / 5 ? `Silence here isn't a no: ${r.waiting} of ${r.judged} are still waiting. ` : `Few are left waiting here (${r.waiting} of ${r.judged}), so one more short comment is worth it. `;
  const allowed = t.claiming.free ? "Its guide says you don't need permission." : t.guide ? `We found no rule in ${t.guide} that you have to be assigned first.` : "We found no contributing guide, so no rule that you have to be assigned first.";
  return `${silent}${allowed} If nobody else has a pull request open for the issue, a small one that names it is fair.${mostly ? " Expect it to wait too." : ""}`;
}

/** The share that counts for a stranger: people with one or two, when there are enough of them. */
const share = (t: Treats) => { const r = t.welcome?.record; if (!r) return -1; const n = r.newcomers; return n.judged >= 10 ? n.merged / n.judged : r.merged / r.judged; };

export async function outsiders(asked: string[], token?: string): Promise<{ text: string; data: object }> {
  const repos = [...new Map(asked.map((a) => repoFrom(a)).filter((r) => r !== null).map((r) => [r!.toLowerCase(), r!])).values()].slice(0, MOST_PROJECTS);
  const read = await Promise.all(repos.map((r) => treatmentOf(r, token).catch((e: unknown) => { if (repos.length === 1) throw e; return { repo: r, failed: e instanceof GithubApiError && e.status === 404 ? "GitHub has nothing public at that address." : "GitHub didn't answer for this one. Try it again in a minute." }; })));
  const good = read.filter((t): t is Treats => !("failed" in t)).sort((a, b) => share(b) - share(a)), bad = read.filter((t) => "failed" in t);
  const one = (t: Treats) => {
    const w = t.welcome, n = w?.record?.newcomers;
    return [`${t.repo}: ${t.archived ? "Archived." : answerOf(w)}`, w ? `  - ${w.say}` : t.archived ? "" : "  - Too few pull requests from outside in the last four months to count.", n && n.judged >= 5 && n.judged < w!.record!.judged ? `  - From people who sent only one or two: ${n.merged} of ${n.judged} merged.` : "", `  - If they asked and nobody answered: ${ifNobodyAnswers(t)}`, `  - https://tryintellirag.vercel.app/${t.repo}`].filter(Boolean).join("\n");
  };
  const text = [good.length > 1 ? "The one that merges most from people new to it comes first." : "", ...good.map(one), ...bad.map((b) => `${b.repo}: ${b.failed}`), good.some((t) => t.welcome?.record) ? "Counted from what was opened, so the ones nobody answered are in it. These shares moved 10 points on average in four months across 28 projects, so a small gap between two projects means nothing." : "", "It says how a project has treated others. It doesn't promise anything about theirs."].filter(Boolean).join("\n\n");
  return { text, data: { projects: good.map((t) => ({ repo: t.repo, archived: t.archived, answer: answerOf(t.welcome), record: t.welcome?.record ?? null, medianHours: t.welcome?.hours ?? null, ifNobodyAnswers: ifNobodyAnswers(t) })), failed: bad.map((b) => b.repo) } };
}
