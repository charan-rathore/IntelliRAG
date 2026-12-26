import type { WebHit } from "./types";

const TIMEOUT_MS = 12_000;

/** POSTs JSON and returns the reply. Errors name the provider and the status, never the key or what the server said. */
export async function postJson<T>(name: string, url: string, headers: Record<string, string>, body: object, fetchImpl: typeof fetch): Promise<T> {
  let response: Response;
  try {
    response = await fetchImpl(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new Error(`${name} could not be reached.`);
  }
  if (!response.ok) {
    void response.body?.cancel().catch(() => undefined);
    throw new Error(`${name} search failed (HTTP ${response.status}).`);
  }
  try {
    return (await response.json()) as T;
  } catch {
    throw new Error(`${name} sent a reply that couldn't be read.`);
  }
}

/** One result, trimmed for the page. Null for anything that isn't a web link. */
export function toHit(title: string | null | undefined, url: unknown, text: string | null | undefined): WebHit | null {
  if (typeof url !== "string" || !/^https?:\/\//i.test(url)) return null;
  return {
    title: (title?.trim() || url).slice(0, 200),
    url,
    snippet: (text ?? "").replace(/\s+/g, " ").trim().slice(0, 300),
  };
}
