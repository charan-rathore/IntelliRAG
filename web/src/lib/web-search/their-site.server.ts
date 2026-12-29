import { firecrawlConfig, scrapeWithFirecrawl } from "../rag/firecrawl.server";
import { postJson } from "./request";
import { answerFrom, type Page, pagesToRead, type SiteAnswer, tidy } from "./their-site";

type Env = Record<string, string | undefined>;
type Found = { title?: string; url?: string; content?: string; raw_content?: string | null; score?: number };
/** A page that takes longer than this isn't worth the wait: the reader is looking at a spinner. */
const PAGE_MS = 25_000;

/** Tavily finds the page and sends a copy of it. Firecrawl, when there's a key, reads the page itself, which is cleaner. */
export const canReadSites = (env: Env) => !!env.TAVILY_API_KEY?.trim();

/** One search and at most two pages. Null when the site doesn't answer. Throws when nothing could be read, which isn't a no. */
export async function askTheirSite(repo: string, site: string, question: string, env: Env = process.env, fetchImpl: typeof fetch = fetch): Promise<SiteAnswer | null> {
  const key = env.TAVILY_API_KEY?.trim(), reader = firecrawlConfig(env);
  if (!key) return null;
  const { results = [] } = await postJson<{ results?: Found[] }>(
    "Tavily", "https://api.tavily.com/search", { Authorization: `Bearer ${key}` },
    { query: `${question.slice(0, 340)} ${repo.split("/")[1]}`, search_depth: "basic", max_results: 10, include_domains: [site], include_raw_content: "markdown" }, fetchImpl,
  );
  const hits = results.flatMap((r) => (typeof r.url === "string" && /^https?:/i.test(r.url) ? [{ url: r.url, title: r.title?.trim() || r.url, score: r.score ?? 0 }] : []));
  const read = await Promise.all(pagesToRead(hits, site).map(async ({ url, title, copies }): Promise<Page | null> => {
    const page = reader && await scrapeWithFirecrawl(url, reader, { fetchImpl, timeoutMs: PAGE_MS }).catch((e: unknown) => { console.warn(`their-site: ${e instanceof Error ? e.message : "page not read"}`); return null; });
    const at = (r: Found) => { try { return tidy(r.url!); } catch { return ""; } };
    // What the search picked from an older copy of the page is usually on this one too, and only words found here are shown.
    const same = results.filter((r) => copies.includes(at(r))), kept = same.filter((r) => at(r) === url).map((r) => r.raw_content?.trim()).find(Boolean);
    const passages = same.flatMap((r) => (r.content ?? "").split("[...]"));
    // The search keeps its own copy of the page. It's rougher, and it does when the page itself can't be read.
    const text = page?.markdown ?? kept;
    return text ? { url, title: page?.title ?? title, text, passages } : null;
  }));
  const open = read.filter((p): p is Page => p !== null);
  if (read.length && !open.length) throw new Error("The page couldn't be read.");
  return answerFrom(open, question, repo.split("/")[1]);
}
