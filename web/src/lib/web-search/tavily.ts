import { postJson, toHit } from "./request";
import type { Provider } from "./types";

type Reply = { results?: Array<{ title?: string; url?: string; content?: string }> };

/** Tavily takes a query of up to 400 characters and has no field for the objective. */
export const tavily: Provider = {
  name: "Tavily",
  keyName: "TAVILY_API_KEY",
  async search({ query, limit }, key, fetchImpl = fetch) {
    const reply = await postJson<Reply>(
      "Tavily",
      "https://api.tavily.com/search",
      { Authorization: `Bearer ${key}` },
      { query: query.slice(0, 400), search_depth: "basic", max_results: limit ?? 5 },
      fetchImpl,
    );
    return (reply.results ?? []).map((r) => toHit(r.title, r.url, r.content)).filter((hit) => hit !== null);
  },
};
