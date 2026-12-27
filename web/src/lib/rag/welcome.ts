/**
 * How a project treats pull requests from people who don't work on it: how many it merges, how fast, and how
 * many are waiting. The best issue is wasted effort where nobody answers, and an issue list doesn't show that.
 */

export type ClosedPull = {
  number: number;
  created_at: string;
  closed_at: string | null;
  merged_at: string | null;
  author_association?: string;
  user?: { login: string; type?: string } | null;
};

export type Welcome = {
  /** Pull requests from outside among the last ones closed, newest first: merged or not. */
  recent: Array<{ number: number; merged: boolean }>;
  merged: number;
  people: number;
  /** Half of the merged ones took less than this, from opening to merging. */
  hours: number | null;
  waiting: number;
  mood: "good" | "slow" | "shut" | "few";
  say: string;
};

const INSIDE = /^(?:OWNER|MEMBER|COLLABORATOR)$/;
/** Too few to say anything about how they treat people. */
const ENOUGH = 5;
const CROWDED = 50;

const wait = (hours: number) =>
  hours < 1 ? "an hour" : hours < 36 ? `${Math.round(hours)} hour${Math.round(hours) === 1 ? "" : "s"}` : `${Math.round(hours / 24)} days`;

/** `waiting` is how many are open now; the read stops at 100, so 100 means "100 or more". */
export function welcomeOf(closed: ClosedPull[], waiting: number): Welcome | null {
  const outside = closed.filter((p) => p.author_association && !INSIDE.test(p.author_association) && p.user?.type !== "Bot" && !/\[bot\]$/.test(p.user?.login ?? "[bot]"));
  if (!closed.length) return null;
  const merged = outside.filter((p) => p.merged_at);
  const took = merged.map((p) => (Date.parse(p.merged_at!) - Date.parse(p.created_at)) / 3_600_000).sort((a, b) => a - b);
  const hours = took.length ? took[Math.floor((took.length - 1) / 2)]! : null, share = outside.length ? merged.length / outside.length : 0;
  const mood = outside.length < ENOUGH ? "few" : !merged.length ? "shut" : share >= 0.5 && hours! <= 24 * 7 ? "good" : "slow";
  const people = new Set(merged.map((p) => p.user?.login)).size;
  const queue = waiting >= CROWDED ? ` ${waiting >= 100 ? "Over 100" : waiting} are waiting now, so yours may too.` : "";
  const say = mood === "few"
    ? `Only ${outside.length} of the last ${closed.length} pull requests closed here came from outside, so ask in the issue before you put in much work.`
    : mood === "shut"
      ? `None of the last ${outside.length} pull requests from outside was merged. Ask first if they take them.`
      : `${merged.length} of the last ${outside.length} pull requests from outside were merged${people > 1 ? `, from ${people} people` : ""}, half of them within ${wait(hours!)}.${queue}`;
  return { recent: outside.slice(0, 60).map((p) => ({ number: p.number, merged: Boolean(p.merged_at) })), merged: merged.length, people, hours: hours === null ? null : Math.round(hours * 10) / 10, waiting, mood, say };
}
