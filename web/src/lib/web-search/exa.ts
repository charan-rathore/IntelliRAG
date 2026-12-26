import { postJson, toHit } from "./request";
import type { Provider } from "./types";

type Reply = { results?: Array<{ title?: string | null; url?: string; highlights?: string[] }> };

/** Exa's recommended request: the query, what it's for, and the passages that match. https://exa.ai/docs/reference/search */
export const exa: Provider = {
  name: "Exa",
  keyName: "EXA_API_KEY",
  async search({ query, objective, limit }, key, fetchImpl = fetch) {
    const reply = await postJson<Reply>(
      "Exa",
      "https://api.exa.ai/search",
      { "x-api-key": key },
      { query, objective, type: "auto", ...(limit ? { numResults: limit } : {}), contents: { highlights: true } },
      fetchImpl,
    );
    return (reply.results ?? []).map((r) => toHit(r.title, r.url, r.highlights?.join(" … "))).filter((hit) => hit !== null);
  },
};
