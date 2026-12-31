/** POST /api/check: marks an answer against a public repository as it stands now. */
import { Proofreader, type Mark } from "./proofread";
import { repoFrom } from "./landing-repo";
import { archiveFiles, ArchiveError } from "./rag/repo-archive.server";

export type Checked = { repo: string; commit: string | null; files: number; marks: Mark[] };
export const MAX_ANSWER = 30_000;
/** Each check streams a whole repository, so only a few run at once on one machine. */
const AT_ONCE = 4;
/** More than any real answer names. Thousands would hold the machine for minutes. */
export const MAX_CLAIMS = 400;
const TIME = 25_000;
let running = 0;

const WHY = {
  missing: [404, "GitHub has no public repo with that name."],
  big: [413, "That repo is over 300 MB packed. The command-line tool has no limit."],
  slow: [504, "GitHub took too long to send that repo. Try again, or use the command-line tool."],
  busy: [429, "A few checks are already running. Try again in a moment."], failed: [502, "GitHub didn't send the whole repo, so nothing was marked. Try again."],
} as const;
const reply = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function handleCheckRequest(request: Request): Promise<Response> {
  const body = (await request.json().catch(() => null)) as { repo?: unknown; answer?: unknown } | null;
  const repo = typeof body?.repo === "string" ? repoFrom(body.repo.slice(0, 300)) : null, answer = typeof body?.answer === "string" ? body.answer.replace(/\r\n?/g, "\n") : "";
  if (!repo) return reply({ error: "Give the repo as owner/name, or paste its GitHub link." }, 400);
  if (!answer.trim()) return reply({ error: "Paste the answer you were given." }, 400);
  if (answer.length > MAX_ANSWER) return reply({ error: `That's ${answer.length.toLocaleString("en-US")} characters. Up to ${MAX_ANSWER.toLocaleString("en-US")} fit.` }, 413);
  const reader = new Proofreader(answer);
  // Nothing to look up, so there's no reason to fetch anything.
  if (reader.empty) return reply({ repo, commit: null, files: 0, marks: [] } satisfies Checked);
  if (reader.size > MAX_CLAIMS) return reply({ error: `That names ${reader.size.toLocaleString("en-US")} files and functions. Up to ${MAX_CLAIMS} fit, or use the command-line tool.` }, 413);
  if (running >= AT_ONCE) return reply({ error: "A few checks are already running. Try again in a moment." }, 429);
  running++;
  try {
    let files = 0; const until = Date.now() + TIME;
    const archive = archiveFiles(repo, "HEAD", (path, size) => { files++; return reader.wants(path, size); }, TIME);
    let next = await archive.next();
    for (; !next.done; next = await archive.next()) { if (Date.now() > until) throw new ArchiveError("slow"); reader.look(next.value.path, next.value.text); }
    return reply({ repo, commit: next.value.commit, files, marks: reader.marks(answer) } satisfies Checked);
  } catch (e) {
    const [status, error] = WHY[e instanceof ArchiveError ? e.why : "failed"];
    return reply({ error }, status);
  } finally {
    running--;
  }
}
