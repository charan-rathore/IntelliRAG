import { postJson, toHit } from "./request";
import type { Provider, WebHit } from "./types";

type Result = { title?: string; url?: string; content?: string; score?: number };

/**
 * Tavily scores every result from 0 to 1. On questions a project's pages
 * answer, the page that does scored 0.44 and up. When they don't, the best it
 * could offer scored 0.08: a list of recent commits.
 */
const WORTH_READING = 0.25;
const words = (t: string) => new Set(t.toLowerCase().match(/[a-z\d_]{3,}/g) ?? []);

/** A result comes as up to three pieces of the page. The one closest to the question is the one to show. */
function piece(content: string | undefined, query: string): string {
  const asked = words(query), near = (t: string) => { let n = 0; for (const w of words(t.slice(0, 600))) if (asked.has(w)) n++; return n; };
  return (content ?? "").split(/\s*\[\.\.\.\]\s*/).map((t) => t.replace(/^#+\s+.*$/gm, "").replace(/\\([_*[\]`])/g, "$1").trim()).filter(Boolean).sort((a, b) => near(b) - near(a))[0] ?? "";
}

export const tavily: Provider = {
  name: "Tavily",
  keyName: "TAVILY_API_KEY",
  async search({ query, limit, project, exact }, key, fetchImpl = fetch) {
    const ask = async (more: object): Promise<Result[]> => (await postJson<{ results?: Result[] }>(
      "Tavily",
      "https://api.tavily.com/search",
      { Authorization: `Bearer ${key}` },
      // One credit each. "advanced" costs two, and these are short, focused questions.
      { query: query.slice(0, 400), search_depth: "basic", max_results: limit ?? 5, ...(exact ? { exact_match: true } : {}), ...more },
      fetchImpl,
    )).results ?? [];
    const hits = (found: Result[]) => found.filter((r) => (r.score ?? 1) >= WORTH_READING).map((r) => toHit(r.title, r.url, piece(r.content, query))).filter((h): h is WebHit => h !== null);
    if (!project) return hits(await ask({}));
    // The project's own issues, releases and discussions first: that's where its maintainers write.
    const home = hits(await ask({ include_domains: [`github.com/${project}`] }));
    if (home.length) return home;
    // Then everywhere, but only pages that are about this project. "Does it support Deno?" finds four other clients.
    const named = new RegExp(`(?<![\\w-])${project.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w-])`, "i");
    return hits((await ask({ query: (query.includes(project) ? query : `${query} ${project}`).slice(0, 400) })).filter((r) => named.test(`${r.url} ${r.title} ${r.content}`)));
  },
};
