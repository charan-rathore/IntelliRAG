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
  /** Pull requests from outside among the last ones closed. */
  outside: number;
  merged: number;
  people: number;
  /** Half of the merged ones took less than this, from opening to merging. */
  hours: number | null;
  waiting: number;
  mood: "good" | "slow" | "shut" | "few";
  say: string;
  /** Every pull request from outside opened one to four months ago, and where it is now. Null when only closed ones could be read. */
  record: Record | null;
  /** Of the last hundred changes, how many came from a pull request that GitHub shows as closed. */
  byHand?: number;
};

export type Record = {
  judged: number; merged: number; waiting: number; closed: number;
  /** The same for people with one or two in the sample. A regular's luck says little about yours. */
  newcomers: { judged: number; merged: number };
  /** GitHub had more than the two hundred it hands over. */
  sampled: boolean;
};
export type Opened = ClosedPull & { state: string; draft?: boolean };

const INSIDE = /^(?:OWNER|MEMBER|COLLABORATOR)$/;
const outsider = (p: ClosedPull) => !!p.author_association && !INSIDE.test(p.author_association) && p.user?.type !== "Bot" && !/\[bot\]$/.test(p.user?.login ?? "[bot]");
/** Too few to say anything about how they treat people. */
const ENOUGH = 5;
const CROWDED = 50;

const wait = (hours: number) =>
  hours < 1 ? "an hour" : hours < 36 ? `${Math.round(hours)} hour${Math.round(hours) === 1 ? "" : "s"}` : `${Math.round(hours / 24)} days`;

/** `waiting` is how many are open now; the read stops at 100, so 100 means "100 or more". */
export function welcomeOf(closed: ClosedPull[], waiting: number): Welcome | null {
  const outside = closed.filter(outsider);
  if (!closed.length) return null;
  const merged = outside.filter((p) => p.merged_at);
  const took = merged.map((p) => (Date.parse(p.merged_at!) - Date.parse(p.created_at)) / 3_600_000).sort((a, b) => a - b);
  const hours = took.length ? took[Math.floor((took.length - 1) / 2)]! : null, share = outside.length ? merged.length / outside.length : 0;
  const mood = outside.length < ENOUGH ? "few" : !merged.length ? "shut" : share >= 0.5 && hours! <= 24 * 7 ? "good" : "slow";
  const people = new Set(merged.map((p) => p.user?.login)).size;
  const queue = waiting >= CROWDED ? ` ${waiting >= 100 ? "Over 100" : waiting} are waiting now, so yours may too.` : "";
  const say = mood === "few"
    ? `${outside.length ? `Only ${outside.length}` : "None"} of the last ${closed.length} pull requests closed here came from outside, so ask in the issue before you put in much work.`
    : mood === "shut"
      ? `None of the last ${outside.length} pull requests from outside was merged. Ask first if they take them.`
      : `${merged.length} of the last ${outside.length} pull requests from outside were merged${people > 1 ? `, from ${people} people` : ""}, half of them within ${wait(hours!)}.${queue}`;
  return { outside: outside.length, merged: merged.length, people, hours: hours === null ? null : Math.round(hours * 10) / 10, waiting, mood, say, record: null };
}

const DAY = 86_400_000;
/** The two stretches read: long enough ago to have had a fair chance, recent enough to be how things are now. */
export const stretches = (now: number) => [[75, 31], [120, 76]].map(([from, to]) => [from!, to!].map((d) => new Date(now - d * DAY).toISOString().slice(0, 10)).join(".."));

/**
 * Counts what happened to everything that was opened, not only what was closed. A project that leaves half of them
 * unanswered closes the good ones quickly and looks kind: Godot read 58% this way and is 37%. Batsy
 * (github.com/KinjalGoswami68/batsy) got this right before we did. `team` is who GitHub lets be assigned: some
 * members keep that private and look like strangers otherwise.
 */
export function recordOf(opened: Opened[], team: ReadonlySet<string>, sampled: boolean): Welcome | null {
  const judged = opened.filter((p) => outsider(p) && !team.has(p.user!.login.toLowerCase()) && !(p.state === "open" && p.draft));
  if (judged.length < 10) return null;
  const merged = judged.filter((p) => p.merged_at), waiting = judged.filter((p) => p.state === "open").length, closed = judged.length - merged.length - waiting;
  const by = new Map<string, number>(); for (const p of judged) by.set(p.user!.login, (by.get(p.user!.login) ?? 0) + 1);
  const once = judged.filter((p) => by.get(p.user!.login)! < 3);
  const took = merged.map((p) => (Date.parse(p.merged_at!) - Date.parse(p.created_at)) / 3_600_000).sort((a, b) => a - b);
  const hours = took.length ? took[Math.floor((took.length - 1) / 2)]! : null, share = merged.length / judged.length;
  const rest = [waiting && `${waiting} ${waiting === 1 ? "is" : "are"} still waiting`, closed && `${closed} ${closed === 1 ? "was" : "were"} closed`].filter(Boolean).join(" and ");
  const say = merged.length
    ? `${merged.length} of ${judged.length} pull requests from outside, opened one to four months ago, were merged${took.length >= 5 ? `, half of them within ${wait(hours!)}` : ""}.${rest ? ` ${rest[0]!.toUpperCase()}${rest.slice(1)}.` : ""}`
    : `None of the ${judged.length} pull requests from outside opened one to four months ago was merged.${rest ? ` ${rest}.` : ""} Ask first if they take them.`;
  return {
    outside: judged.length, merged: merged.length, people: new Set(merged.map((p) => p.user!.login)).size, hours: hours === null ? null : Math.round(hours * 10) / 10, waiting,
    mood: !merged.length ? "shut" : share >= 0.5 && hours! <= 24 * 7 ? "good" : "slow", say,
    record: { judged: judged.length, merged: merged.length, waiting, closed, newcomers: { judged: once.length, merged: once.filter((p) => p.merged_at).length }, sampled },
  };
}

/** What each project writes in a commit when it takes a pull request without GitHub's merge button. */
const BY_HAND = /^(?:GitHub-Pull-Request: \S+#\d+|Pull Request resolved: https:\/\/github\.com\/\S+\/pull\/\d+|Closes #\d+ from \S+)/m;
export function landedByHand(w: Welcome, messages: string[]): Welcome {
  const n = messages.filter((m) => BY_HAND.test(m)).length;
  if (n < 5) return w;
  return { ...w, mood: "slow", byHand: n, record: null, say: `It takes changes without GitHub's merge button, so its pull requests look closed even when they went in. ${n} of its last ${messages.length} changes came from one. Read how in its contributing guide first.` };
}

/** The answer in a few words. Close to a line, it says "about": two hundred pull requests can be several points off the whole. */
export function answerOf(w: Welcome | null): string {
  const r = w?.record;
  if (!w || (!r && w.mood === "few")) return "Too early to say.";
  if (w?.byHand) return "Yes, in its own way.";
  if (!w.merged) return "Not lately.";
  if (r && r.waiting > r.judged / 2) return "Most are still waiting.";
  const share = w.merged / w.outside;
  return share > 0.56 ? "Mostly, yes." : share >= 0.44 ? "About half the time." : share > 0.26 ? "Sometimes." : share >= 0.14 ? "About one in five." : "Rarely.";
}
