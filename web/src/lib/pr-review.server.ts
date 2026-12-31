/** POST /api/review: the half of a review that needs the whole repo. The browser sends names, never the diff. */
import { repoFrom } from "./landing-repo";
import { RepoReader, type Asked, type Neighbours } from "./pr-review";
import { archiveFiles, ArchiveError } from "./rag/repo-archive.server";

/** Read as it streams, one file at a time, so a big repo costs time and not memory. */
const MOST = 300 << 20;
export async function neighbours(repo: string, head: string, names: Asked[], touched: string[], timeMs = 25_000): Promise<Neighbours> {
  const reader = new RepoReader(names, touched), until = Date.now() + timeMs, archive = archiveFiles(repo, head, (p, size) => reader.wants(p, size), timeMs, MOST);
  try {
    let next = await archive.next();
    for (; !next.done; next = await archive.next()) { if (Date.now() > until) throw new ArchiveError("slow"); reader.look(next.value.path, next.value.text); }
    return reader.answer(next.value.commit);
  } finally { await archive.return({ commit: null }); } // stopped half way, it gives its place back
}

const reply = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const HOW = new Set(["gone", "changed", "added"]);
const isAsked = (v: unknown): v is Asked => { const a = v as Asked; return !!a && typeof a.name === "string" && /^[\w$]{1,100}$/.test(a.name) && typeof a.path === "string" && a.path.length < 500 && HOW.has(a.how) && ["py", "js", "go", "rs"].includes(a.family) && (a.takes === undefined || (Array.isArray(a.takes) && a.takes.length < 60 && a.takes.every((t) => typeof t === "string" && t.length < 2000))) && [a.was, a.now].every((s) => s === undefined || (typeof s === "string" && s.length < 4000)); };

export async function handleReviewRequest(request: Request): Promise<Response> {
  const b = (await request.json().catch(() => null)) as { repo?: unknown; head?: unknown; asked?: unknown; touched?: unknown } | null;
  const repo = typeof b?.repo === "string" ? repoFrom(b.repo.slice(0, 300)) : null;
  if (!repo || typeof b?.head !== "string" || !/^[0-9a-f]{40}$/.test(b.head) || !Array.isArray(b.asked) || b.asked.length > 120 || !b.asked.every(isAsked) || !Array.isArray(b.touched) || b.touched.length > 300 || !b.touched.every((t) => typeof t === "string" && t.length < 500)) return reply({ error: "That doesn't look like a pull request." }, 400);
  try { return reply(await neighbours(repo, b.head, b.asked, b.touched as string[])); }
  catch (e) {
    const why = e instanceof ArchiveError ? e.why : "failed";
    if (why === "busy") return reply({ error: "A few reviews are already running. Try again in a moment." }, 429);
    return reply({ error: why === "big" ? "This repo is over 300 MB packed, too big to read here." : why === "slow" ? "This repo is too big to read in time." : "GitHub didn't send this repo. Try again in a minute." }, why === "big" ? 413 : 502);
  }
}
