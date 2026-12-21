/**
 * Tavily web search, used only to find *where else* an error has been seen
 * (an upstream bug, a forum thread, a changelog entry). Results are returned
 * as links labelled as web results; they are never mixed into the cited
 * evidence for an answer, which stays limited to sources the user imported.
 *
 * Opt-in through TAVILY_API_KEY. The key never appears in errors or output.
 */

export type WebHit = { title: string; url: string; snippet: string; score: number };

export function tavilyKey(env: Record<string, string | undefined> = process.env): string | null {
  return env.TAVILY_API_KEY?.trim() || null;
}

/** Default Tavily searches one issue-scout run may make (one per pickable issue). */
export const TAVILY_DEFAULT_CALLS_PER_RUN = 5;

/** The per-run Tavily cap: TAVILY_MAX_CALLS_PER_RUN when it is a whole number, else the default. */
export function tavilyCallsPerRun(env: Record<string, string | undefined> = process.env): number {
  const raw = env.TAVILY_MAX_CALLS_PER_RUN?.trim();
  if (raw && /^\d+$/.test(raw)) return Number(raw);
  return TAVILY_DEFAULT_CALLS_PER_RUN;
}

export async function tavilySearch(
  query: string,
  apiKey: string,
  opts: { maxResults?: number; includeDomains?: string[]; fetchImpl?: typeof fetch; timeoutMs?: number } = {},
): Promise<WebHit[]> {
  const q = query.trim().slice(0, 400);
  if (!q) return [];
  const doFetch = opts.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 12_000);
  try {
    const res = await doFetch("https://api.tavily.com/search", {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        query: q,
        search_depth: "basic",
        max_results: Math.max(1, Math.min(10, opts.maxResults ?? 5)),
        ...(opts.includeDomains?.length ? { include_domains: opts.includeDomains } : {}),
      }),
    });
    if (!res.ok) {
      void res.body?.cancel().catch(() => undefined);
      throw new Error(`Tavily search failed (HTTP ${res.status}).`);
    }
    const payload = (await res.json()) as { results?: Array<{ title?: string; url?: string; content?: string; score?: number }> };
    return (payload.results ?? [])
      .filter((r) => typeof r.url === "string" && /^https?:\/\//.test(r.url))
      .map((r) => ({
        title: (r.title ?? r.url!).slice(0, 200),
        url: r.url!,
        snippet: (r.content ?? "").replace(/\s+/g, " ").trim().slice(0, 300),
        score: typeof r.score === "number" ? r.score : 0,
      }));
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("Tavily search failed")) throw error;
    throw new Error("Tavily could not be reached.");
  } finally {
    clearTimeout(timer);
  }
}
