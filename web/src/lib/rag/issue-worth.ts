/**
 * Does it matter? Free and doable say nothing about whether anybody would notice the fix. These do, and each is
 * something you can go and look at: the maintainers' own plan, the people who ran into it, and what goes wrong.
 */
import type { IssueKind, Reason, ScoutIssue } from "./issue-scout";
import { criticalBecause } from "./issue-map";

export type Worth = {
  /** Sentences, the strongest first. */
  matters: string[];
  /** The strongest in a few words, for a list. Null when nobody but the reporter has asked. */
  short: string | null;
};
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const day = 86_400_000;
const ago = (days: number) => (days < 1 ? "today" : days === 1 ? "yesterday" : days < 60 ? `${days} days ago` : days < 730 ? `${Math.round(days / 30)} months ago` : `${Math.floor(days / 365)} years ago`);

export function worthOf(issue: ScoutIssue, kind: IssueKind, now = new Date()): Worth {
  const critical = criticalBecause(issue, kind), matters: string[] = []; let short: string | null = null;
  const say = (text: string, few: string) => { matters.push(text); short ??= few; };
  if (critical) say(critical.because, critical.short);
  if (issue.milestone) say(`Maintainers planned it for ${issue.milestone}, so somebody is waiting for it.`, `planned for ${issue.milestone}`);
  const people = issue.reactions ?? 0;
  if (people > 1) say(`${people} people reacted to it.`, `${people} people reacted`);
  const wrote = new Set((issue.commentAuthors ?? []).filter((a, i) => a !== issue.author && a !== "ghost" && !/\[bot\]$/.test(a) && !issue.byMaintainer?.[i]));
  if (wrote.size > 1) say(`${count(wrote.size, "person", "people")} besides the reporter wrote in the thread.`, `${wrote.size} others wrote in`);
  const last = issue.byMaintainer?.lastIndexOf(true) ?? -1, who = issue.commentAuthors?.[last], at = issue.commentDates?.[last];
  if (last >= 0 && who && who !== issue.author) say(`${who}, who can merge here, answered ${at ? ago(Math.max(0, Math.floor((now.getTime() - Date.parse(at)) / day))) : "in the thread"}. Read what they want before you start.`, "a maintainer answered");
  // Said plainly, because it's the commonest reason a good fix sits unread.
  if (!matters.length) matters.push(issue.commentBodies === undefined && issue.comments > 0 ? "Its thread wasn't read, so we can't say who else needs it." : "Nobody but the reporter has asked for it yet. Fine to learn on, but it may wait longer for a review.");
  return { matters, short };
}

/** Can you take it? One word, and what it rests on. */
export function freeOf(p: { pickable: boolean; reasons: Reason[] }): { answer: string; why: string[] } {
  const said = p.reasons.filter((r) => r.about === "free").map((r) => r.text);
  if (!p.pickable) return { answer: "Not right now", why: said };
  return said.length ? { answer: "Ask first", why: said } : { answer: "Yes", why: ["No open pull request, nobody assigned, and nobody in the thread has asked for it."] };
}
