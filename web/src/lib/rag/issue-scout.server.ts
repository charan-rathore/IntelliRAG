/**
 * The server's side of Issue Scout: the `/api/issues` route, the project's own
 * code, web search for error messages, and a short memory of recent answers.
 */
import { calmPost } from "../calm";
import { jevFrom, type Jev } from "../jev";
import { GithubApiError } from "./github";
import { leadsFromCode, type FileLead } from "./issue-scout";
import { type CodeAsk, parseRepoInput, scoutRepository as run, type ScoutHelp, type ScoutResult, type Shelf } from "./issue-scout-run";
import { repoDefinitions } from "./repo-definitions.server";
import { callsPerRun, webSearch } from "../web-search";
import { allowance } from "../web-search/allowance";
import { errorSeenBefore } from "../web-search/objectives";

export { guessTestCommand, parseRepoInput } from "./issue-scout-run";

const fromCode: ScoutHelp["fromCode"] = async (owner, repo, branch, asks) => {
  const code = await repoDefinitions(owner, repo, branch);
  return code && asks.map((a) => leadsFromCode(a, a.named, code));
};

/** Searching the web costs money, and anybody can ask for any project. Past this, a day's answers come without it. */
const maySearch = allowance({ perVisitorHour: Number.POSITIVE_INFINITY, perDay: 150 });

export function scoutRepository(input: Parameters<typeof run>[0] & { env?: Record<string, string | undefined>; shelf?: Shelf }): Promise<ScoutResult> {
  const { env = process.env, shelf, ...rest } = input, web = webSearch(env), target = parseRepoInput(rest.repo);
  return run(rest, {
    fromCode,
    shelf,
    prepare: (owner, repo, branch) => void repoDefinitions(owner, repo, branch),
    ...(web && target ? { search: { calls: callsPerRun(env), run: (error: string) => !maySearch("") ? Promise.reject(new Error("That's all the web searches for today.")) : web.search(errorSeenBefore(`${target.owner}/${target.repo}`, error)) } } : {}),
  });
}

/** Read only in part, so the next try may get more. */
const HALF_READ = /limit ran out|stopped answering|couldn't be read|Couldn't read the comments/;
/** Answers for public repositories, kept a few minutes, and longer for when GitHub won't answer. Never one made for a person. */
const FRESH_MS = 10 * 60_000, STALE_MS = 24 * 3_600_000, KEEP = 60;
const kept = new Map<string, { at: number; result: ScoutResult }>(), shelf: Shelf = new Map();
/** For the tests, which reuse the names of projects. */
export const forget = () => { kept.clear(); shelf.clear(); };

/** The owner's own key, for everybody, when the owner says so. A preview only opens for the owner, so it's always on there. */
export const sharedJev = (env: Record<string, string | undefined>): Jev | null => {
  const j = env.JEV_FOR_EVERYONE === "1" || env.VERCEL_ENV === "preview" ? jevFrom(env) : null;
  return j && { ...j, timeMs: 9_000 };
};
/** A key somebody sent with their own question. Only ever Jev's own address: a visitor can't make this server call one of theirs. */
export function jevHeader(request: Request): Jev | null {
  const key = request.headers.get("x-jev-key")?.trim() ?? "";
  return /^[\x21-\x7e]{8,300}$/.test(key) ? { key, timeMs: 9_000 } : null;
}

const none = { "Cache-Control": "no-store" };
/**
 * An answer that isn't about anybody can be shared for ten minutes, by Vercel and never by a browser. For half an hour
 * after that the next visitor still gets it at once while a new one is made; the page says how old it is. Each instance of
 * this server kept its own before, so the same popular project was read again and again until GitHub had enough of us.
 */
const shared = { ...none, "Vercel-CDN-Cache-Control": "max-age=600, stale-while-revalidate=1800", Vary: "X-Jev-Key" };
/** A lead as the browser sends it back, or nothing. */
function asLead(v: unknown): FileLead | null {
  const l = v as Partial<FileLead> | null;
  return l && typeof l.path === "string" && l.path.length < 400 && typeof l.why === "string" && l.why.length < 600 && ["named", "trace", "symbol", "lexical"].includes(l.strength ?? "") ? { path: l.path, why: l.why, strength: l.strength! } : null;
}

/**
 * POST: the visitor's browser has read the issues itself, and asks only which
 * files the code points to. No GitHub token is involved: the archive is fetched
 * as anyone would, so a private repository can't be reached.
 */
export async function handleLeadsRequest(request: Request): Promise<Response> {
  const text = await request.text().catch(() => "");
  if (!text || text.length > 400_000) return Response.json({ error: "Send up to ten issues." }, { status: 400, headers: none });
  let body: { repo?: unknown; branch?: unknown; asks?: unknown };
  try { body = JSON.parse(text) as typeof body; } catch { return Response.json({ error: "Not JSON." }, { status: 400, headers: none }); }
  const target = typeof body.repo === "string" ? parseRepoInput(body.repo) : null;
  const branch = typeof body.branch === "string" && body.branch.length < 200 ? body.branch : null;
  if (!target || !branch || !Array.isArray(body.asks) || body.asks.length > 10) return Response.json({ error: "Send a repo, a branch and up to ten issues." }, { status: 400, headers: none });
  const asks = (body.asks as Array<Partial<CodeAsk> | null>).map((a): CodeAsk => ({
    title: String(a?.title ?? "").slice(0, 500), body: typeof a?.body === "string" ? calmPost(a.body.slice(0, 60_000)) : null,
    named: (Array.isArray(a?.named) ? a.named : []).slice(0, 10).map(asLead).filter((l): l is FileLead => !!l),
  }));
  return Response.json({ leads: await fromCode(target.owner, target.repo, branch, asks) }, { headers: none });
}

/**
 * The `/api/issues` handler, kept here so it can be tested without the router.
 *
 * The route is unauthenticated and uses the deployment's token, so it answers only for public repositories and its
 * response is never publicly cacheable.
 */
export async function handleIssuesRequest(
  request: Request,
  env: Record<string, string | undefined> = process.env,
): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const repo = (params.get("repo") ?? "").slice(0, 200);
  if (!repo) {
    return Response.json(
      { error: "Pass repo, as owner/name or a github.com URL." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
  const user = params.get("user")?.slice(0, 40) || null;
  const likes = params.get("likes")?.trim().slice(0, 80) || null;
  const limit = Math.max(1, Math.min(10, Number(params.get("limit")) || 5));
  const first = params.get("first") === "1", target = parseRepoInput(repo);
  // The visitor's own key, in a header so that no address or log holds it. It's used for this one search and forgotten.
  const own = jevHeader(request), jev = own ?? sharedJev(env);
  const key = target && !user && !likes && !own ? `${target.owner}/${target.repo}#${target.issue ?? ""}|${first}|${limit}`.toLowerCase() : null;
  const was = key ? kept.get(key) : undefined;
  if (was && Date.now() - was.at < FRESH_MS) return Response.json(was.result, { headers: shared });
  try {
    const result = await scoutRepository({ repo, user, likes, first, limit, token: env.GITHUB_TOKEN?.trim() || undefined, env, shelf, jev });
    if (key) { kept.delete(key); kept.set(key, { at: Date.now(), result }); for (const old of kept.keys()) { if (kept.size <= KEEP) break; kept.delete(old); } }
    return Response.json(result, { headers: key && !HALF_READ.test(result.notes.join(" ")) ? shared : none });
  } catch (error) {
    if (error instanceof GithubApiError) {
      const limited = error.status === 403 || error.status === 429;
      if (limited && was && Date.now() - was.at < STALE_MS) {
        const hours = Math.round((Date.now() - was.at) / 3_600_000);
        return Response.json({ ...was.result, notes: [`GitHub is busy, so this is from ${hours < 1 ? "less than an hour" : hours === 1 ? "an hour" : `${hours} hours`} ago. Check the issue is still free.`, ...was.result.notes] }, { headers: none });
      }
      const message =
        error.status === 404
          ? "That repository doesn't exist or isn't public."
          : limited
            ? "GitHub's rate limit was hit. Try again in a few minutes."
            : error.status === 504
              ? "GitHub took too long to answer. Try again in a minute."
              : `GitHub returned HTTP ${error.status}.`;
      return Response.json(
        { error: message, ...(limited ? { code: "rate_limited" } : {}) },
        { status: error.status === 404 ? 404 : 502, headers: { "Cache-Control": "no-store" } },
      );
    }
    return Response.json(
      { error: error instanceof Error ? error.message : "Issue Scout failed." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
}
