/**
 * The landing console's three tabs, and how /lab reads what they send.
 * Ask and Bug → file ask the text as a question (the issue as written is the
 * question); Search code opens the lab's code search with the text in it.
 */
export type ConsoleMode = "ask" | "search" | "issue";

const MAX = 500;

export function consoleTarget(mode: ConsoleMode, text: string): string {
  const t = text.trim().slice(0, MAX);
  if (mode === "search") return `/lab?${new URLSearchParams({ search: t })}`;
  return t ? `/lab?${new URLSearchParams({ q: t })}` : "/lab";
}

export type LabIntent = { kind: "ask" | "search"; text: string };

export function readLabIntent(href: string): LabIntent | null {
  const url = new URL(href);
  const search = url.searchParams.get("search");
  if (search !== null) return { kind: "search", text: search.trim().slice(0, MAX) };
  const q = url.searchParams.get("q")?.trim().slice(0, MAX);
  return q ? { kind: "ask", text: q } : null;
}
