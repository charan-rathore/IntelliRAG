import { exa } from "./exa";
import { tavily } from "./tavily";
import type { Provider, WebHit, WebQuery } from "./types";

export type { WebHit, WebQuery } from "./types";

type Env = Record<string, string | undefined>;

/** Tried in this order. The first one with a key is used. */
const PROVIDERS: Provider[] = [exa, tavily];

export type WebSearch = { name: string; search: (ask: WebQuery) => Promise<WebHit[]> };

/** The web search this deployment has a key for, or null. Everything that uses it works without one. */
export function webSearch(env: Env = process.env, fetchImpl?: typeof fetch): WebSearch | null {
  for (const provider of PROVIDERS) {
    const key = env[provider.keyName]?.trim();
    if (!key) continue;
    return {
      name: provider.name,
      search: async (ask) => (ask.query.trim() ? provider.search({ ...ask, query: ask.query.trim() }, key, fetchImpl) : []),
    };
  }
  return null;
}

const DEFAULT_CALLS_PER_RUN = 5;

/** How many searches one look through a project's issues may make. */
export function callsPerRun(env: Env = process.env): number {
  // The second name is the one it had when Tavily was the only provider.
  const said = (env.WEB_SEARCH_CALLS_PER_RUN ?? env.TAVILY_MAX_CALLS_PER_RUN)?.trim();
  return said && /^\d+$/.test(said) ? Number(said) : DEFAULT_CALLS_PER_RUN;
}
