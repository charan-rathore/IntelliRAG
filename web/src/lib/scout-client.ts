import { hasJev, jevHeaders } from "./jev-kept";
import type { ScoutResult } from "./rag/issue-scout-run";

/** Asks our server, and the visitor's own browser when the server has used up GitHub's allowance. */
export async function scout(repo: string, user = "", first = true, limit = 6, likes = ""): Promise<ScoutResult> {
  const params = new URLSearchParams({ repo, limit: String(limit) });
  if (user) params.set("user", user);
  if (likes) params.set("likes", likes);
  if (first) params.set("first", "1");
  // A search with your own key has an address of its own, so it never gets an answer made for somebody without one.
  if (hasJev()) params.set("second", "1");
  const res = await fetch(`/api/issues?${params}`, { headers: jevHeaders(), signal: AbortSignal.timeout(45_000) }).catch((e: unknown) => { throw new Error(e instanceof Error && e.name === "TimeoutError" ? "GitHub is slow to answer right now. Try again in a minute." : "Couldn't reach IntelliRAG. Are you online?"); });
  const body = (await res.json().catch(() => ({ error: "That took too long. Try again in a minute." }))) as ScoutResult & { error?: string; code?: string };
  if (res.ok) return body;
  if (body.code !== "rate_limited") throw new Error(body.error ?? "Something went wrong.");
  const { scoutHere } = await import("@/lib/rag/issue-scout.browser");
  return scoutHere({ repo, user: user || undefined, likes: likes || undefined, first, limit });
}
