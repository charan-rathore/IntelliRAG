/** An issue someone pasted, so the docs can be asked what it asks. */
export function issueIn(text: string): { repo: string; number: number } | null {
  const m = /github\.com\/([A-Za-z0-9-]+\/[A-Za-z0-9._-]+)\/issues\/(\d{1,9})(?!\d)/i.exec(text) ?? /^\s*([A-Za-z0-9-]+\/[A-Za-z0-9._-]+)#(\d{1,9})\s*$/.exec(text);
  return m ? { repo: m[1]!, number: Number(m[2]) } : null;
}

/** "[Bug]: feat(cli): how do I X" asks "how do I X". The labels people put in front aren't part of it. */
export function askedBy(title: string): string {
  const bare = title.replace(/^(?:\s*(?:\[[^\]]{1,40}\]|(?:bug|question|help|docs?|feature request|support)\b(?=\s*[:：-])|[a-z]+\([\w./ -]+\)(?=:))\s*[:：-]?\s*)+/i, "").trim();
  return bare || title.trim();
}

export async function questionOf(repo: string, number: number, fetchImpl: typeof fetch = fetch): Promise<string | null> {
  const r = await fetchImpl(`https://api.github.com/repos/${repo}/issues/${number}`, { signal: AbortSignal.timeout(10_000) }).catch(() => null);
  if (!r?.ok) return null;
  const { title } = (await r.json()) as { title?: string };
  return title ? askedBy(title) : null;
}

/** What to paste under the issue. The line comes first, so nobody has to open the link to be helped. */
export function replyWith(line: { quote: string | null; code: string | null; title: string; link: string; version: string | null }): string {
  const fence = line.code?.includes("```") ? "````" : "```";
  return [
    line.quote && line.quote.split("\n").map((l) => `> ${l}`).join("\n"),
    line.code && `${fence}\n${line.code}\n${fence}`,
    `From [${line.title.replace(/[[\]]/g, "").trim()}](${line.link.replace(/\)/g, "%29")})${line.version ? `, for version ${line.version.replace(/^v/i, "")}` : ""}.`,
  ].filter(Boolean).join("\n\n");
}
