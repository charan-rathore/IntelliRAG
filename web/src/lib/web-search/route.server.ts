import { repoFrom } from "../landing-repo";
import { firecrawlConfig } from "../rag/firecrawl.server";
import { allowance } from "./allowance";
import { webSearch, type WebHit } from "./index";
import { unansweredQuestion } from "./objectives";
import { siteOf, type SiteAnswer } from "./their-site";
import { askTheirSite, canReadSites } from "./their-site.server";

/** `provider` is null when this deployment has no search key, and the page then offers nothing. */
export type WebReply = {
  provider: string | null; hits: WebHit[];
  /** This deployment can read a project's own website. */
  reads?: boolean;
  /** What opens the pages: Firecrawl with a key, or the search's own copy without one. */
  reader?: "Firecrawl" | "Tavily";
  /** Set when the project's website was asked. A null answer means it was read and doesn't say. */
  site?: { host: string; answer: SiteAnswer | null; /** The page that came closest, when its line only shares some of the question's words. */ near?: { title: string; url: string } };
};

const KEEP_ANSWERS = 200;
const KEEP_FOR_MS = 24 * 3_600_000;

const json = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * GET /api/web                      which search is set up, if any
 * GET /api/web?repo=owner/name&q=…  what the web says about a question the docs don't answer
 * …&site=project.dev                 the project's own website first, quoted; the rest of the web only if it doesn't say
 */
export function webHandler(limits = { perVisitorHour: 10, perDay: 100 }) {
  const take = allowance(limits);
  const kept = new Map<string, { at: number; reply: WebReply }>();

  return async function handle(request: Request, env: Record<string, string | undefined> = process.env, fetchImpl?: typeof fetch): Promise<Response> {
    const web = webSearch(env, fetchImpl);
    const params = new URL(request.url).searchParams;
    const question = params.get("q")?.trim().slice(0, 300);
    if (!web || !question) return json({ provider: web?.name ?? null, hits: [], ...(canReadSites(env) ? { reads: true, reader: firecrawlConfig(env) ? "Firecrawl" as const : "Tavily" as const } : {}) } satisfies WebReply);

    const repo = repoFrom(params.get("repo") ?? "");
    if (!repo) return json({ error: "Pass repo, as owner/name." }, 400);
    // Browsers say where a request comes from. Another site can't spend this one's searches.
    if (request.headers.get("sec-fetch-site") === "cross-site") return json({ error: "Open this from IntelliRAG." }, 403);

    const site = canReadSites(env) ? siteOf(params.get("site")) : null;
    const key = `${repo}|${site}|${question}`.toLowerCase();
    const before = kept.get(key);
    if (before && Date.now() - before.at < KEEP_FOR_MS) return json(before.reply);

    const visitor = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    if (!take(visitor)) return json({ error: "That's all the web searches for now. Try again in an hour." }, 429);

    try {
      // The website failing to load is no reason to give up on the rest of the web, so it counts as not read.
      const found = site ? await askTheirSite(repo, site, question, env, fetchImpl).catch(() => undefined) : undefined;
      // A line near the question reads like an answer, and someone may paste it into an issue. So it's a no, with the page to look at.
      const near = found?.close ? { title: found.title, url: found.url } : undefined, answer = near ? null : found;
      const reply: WebReply = {
        provider: web.name,
        hits: answer ? [] : await web.search(unansweredQuestion(repo, question)),
        ...(site && answer !== undefined ? { site: { host: site, answer, ...(near ? { near } : {}) } } : {}),
      };
      kept.delete(key);
      kept.set(key, { at: Date.now(), reply });
      if (kept.size > KEEP_ANSWERS) kept.delete(kept.keys().next().value!);
      return json(reply);
    } catch (error) {
      return json({ error: error instanceof Error ? error.message : "The web search failed." }, 502);
    }
  };
}

export const handleWebRequest = webHandler();
