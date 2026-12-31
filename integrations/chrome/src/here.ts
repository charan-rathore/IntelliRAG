import type { Ask } from "./types";

export type Here = { ask: Ask; label: string; key: string };

/** What this page is about, or nothing. A private project is nothing: its name doesn't leave the page. */
export function here(path: string, isPublic: boolean, me: string, author: string): Here | null {
  const m = /^\/([\w-]+\/[\w.-]+)\/(?:(issues|pull)\/(\d+)|(pulls)\/?$)/.exec(path);
  if (!m || !isPublic || /^(?:orgs|settings|marketplace|topics|sponsors)\//.test(m[1]!)) return null;
  const repo = m[1]!, number = Number(m[3]);
  if (m[4]) return { ask: { kind: "queue", repo }, label: "Which need you?", key: `q:${repo}` };
  if (m[2] === "issues") return { ask: { kind: "issue", repo, number }, label: "Is it free?", key: `i:${repo}#${number}` };
  const mine = Boolean(me) && me === author;
  return { ask: { kind: "pull", repo, number, mine }, label: mine ? "Check it before they do" : "What did it miss?", key: `p:${repo}#${number}:${mine}` };
}
