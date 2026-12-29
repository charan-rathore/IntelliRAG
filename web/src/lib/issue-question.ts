/** An issue someone pasted, so the docs can be asked what it asks. */
export function issueIn(text: string): { repo: string; number: number } | null {
  const m = /github\.com\/([A-Za-z0-9-]+\/[A-Za-z0-9._-]+)\/issues\/(\d{1,9})(?!\d)/i.exec(text) ?? /^\s*([A-Za-z0-9-]+\/[A-Za-z0-9._-]+)#(\d{1,9})\s*$/.exec(text);
  return m ? { repo: m[1]!, number: Number(m[2]) } : null;
}

const LABEL = "bug(?: report)?|question|help(?: wanted)?|docs?|documentation|feature(?: request)?|enhancement|support|usage|issue|request|rfc|proposal|regression|qst|enh";
const FRONT = new RegExp(`^\\s*(?:\\[([^\\]]{1,40})\\]|(?:${LABEL})\\b(?=\\s*[:：-])|[a-z]+\\([\\w./ -]+\\)(?=:))\\s*[:：-]?\\s*`, "i"), ONLY_LABEL = new RegExp(`^\\W*(?:${LABEL})\\W*$`, "i");
/** "[Bug]: feat(cli): how do I X" asks "how do I X". A label isn't part of it. "[Windows]" is, because it changes the answer. */
export function askedBy(title: string): string {
  let bare = title; const about: string[] = [];
  for (let m = FRONT.exec(bare); m; m = FRONT.exec(bare)) { if (m[1] && !ONLY_LABEL.test(m[1])) about.push(m[1].trim()); bare = bare.slice(m[0].length); }
  bare = bare.trim();
  return bare ? `${bare}${about.length ? ` (${about.join(", ")})` : ""}` : title.trim();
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
