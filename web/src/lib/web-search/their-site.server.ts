import { firecrawlConfig, scrapeWithFirecrawl } from "../rag/firecrawl.server";
import { postJson } from "./request";
import { answerFrom, type Page, pagesToRead, type SiteAnswer, tidy } from "./their-site";

type Env = Record<string, string | undefined>;
type Found = { title?: string; url?: string; content?: string; score?: number };
/** A page that takes longer than this isn't worth the wait: the reader is looking at a spinner. */
const PAGE_MS = 25_000;

/** Tavily finds the page, Firecrawl reads it. It takes both. */
export const canReadSites = (env: Env) => !!env.TAVILY_API_KEY?.trim() && !!firecrawlConfig(env)?.apiKey;

/** One search and at most two pages. Null when the site doesn't answer. Throws when nothing could be read, which isn't a no. */
export async function askTheirSite(repo: string, site: string, question: string, env: Env = process.env, fetchImpl: typeof fetch = fetch): Promise<SiteAnswer | null> {
  const key = env.TAVILY_API_KEY?.trim(), reader = firecrawlConfig(env);
  if (!key || !reader) return null;
  const { results = [] } = await postJson<{ results?: Found[] }>(
    "Tavily", "https://api.tavily.com/search", { Authorization: `Bearer ${key}` },
    { query: `${question.slice(0, 340)} ${repo.split("/")[1]}`, search_depth: "basic", max_results: 10, include_domains: [site] }, fetchImpl,
  );
  const hits = results.flatMap((r) => (typeof r.url === "string" && /^https?:/i.test(r.url) ? [{ url: r.url, title: r.title?.trim() || r.url, score: r.score ?? 0 }] : []));
  const read = await Promise.all(pagesToRead(hits, site).map(async ({ url, title }): Promise<Page | null> => {
    const page = await scrapeWithFirecrawl(url, reader, { fetchImpl, timeoutMs: PAGE_MS }).catch(() => null);
    const passages = results.filter((r) => { try { return tidy(r.url!) === url; } catch { return false; } }).flatMap((r) => (r.content ?? "").split("[...]"));
    return page && { url, title: page.title ?? title, text: page.markdown, passages };
  }));
  const open = read.filter((p): p is Page => p !== null);
  if (read.length && !open.length) throw new Error("The page couldn't be read.");
  return answerFrom(open, question);
}
