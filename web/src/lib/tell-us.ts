/**
 * Where somebody goes when an answer here is wrong. GitHub's own form, with the page and what it said filled in,
 * so the one thing left to write is what they expected. Nothing is sent until they press the button there.
 */
export type Shown = { page: string; repo: string; said: string };
const NEW = "https://github.com/charan-rathore/IntelliRAG/issues/new";

export function tellUs({ page, repo, said }: Shown): string {
  const short = said.replace(/\s+/g, " ").trim().slice(0, 600);
  const body = `**What I expected**\n\n\n\n**What it said**\n${short.replace(/^/gm, "> ")}\n\n**Where**\n${page}`;
  return `${NEW}?${new URLSearchParams({ title: `Wrong for ${repo}: `, body })}`;
}
