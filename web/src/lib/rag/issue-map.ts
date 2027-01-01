/**
 * Every open issue in a project, sorted by what it asks for, with the ones that hurt people most on top.
 * "Critical" always comes with the words that say so: the maintainers' own label, or the reporter's title.
 */
import { worthOf } from "./issue-worth";
import { issueKind, type IssueKind, type ScoredIssue, type ScoutIssue } from "./issue-scout";

export type MapIssue = {
  number: number;
  title: string;
  url: string;
  kind: IssueKind;
  labels: string[];
  comments: number;
  reactions: number;
  updatedAt: string;
  /** Why it matters most: a few words for the list, and a sentence quoting the label or the title. Null for the rest. */
  critical: Critical | null;
  /** Any other sign that people want it fixed, in a few words. */
  wanted: string | null;
  /** What stops you from taking it, when what we have read already says so. */
  held: string | null;
  /** Its comments haven't been read, so someone may have claimed it there. */
  unread: boolean;
};

export type Critical = { short: string; because: string };

/** The maintainers' own ranking. "critical-review", "clarity: high" and Vite's "p1-chore" are not about severity. */
const URGENT_LABEL = /\b(?:priority|severity|impact|importance|sev|prio)\b[\s:/_-]*(?:critical|highest|high|urgent|important|major|p?0|p1|s?0|s1)\b|^(?:[\w ]+[:/]\s*)?(?:critical(?:[- ]?(?:bug|issue|urgent))?|blocker|release[- ]blocker|showstopper|urgent|high[- ]priority|p0|p1)$|^p\d-(?:urgent|important|\w+-blocker)$/i;
const SECURITY_LABEL = /^(?:[\w ]+[:/]\s*)?(?:security|vulnerability)(?: (?:issue|bug|vulnerability))?$/i;
const REGRESSION_LABEL = /\bregression\b/i;

/** What a title says goes wrong, worst first. Each one is about the harm, not about the subject. */
const HARM: Array<[RegExp, string]> = [
  [/\b(?:RCE|remote code execution|(?:sql|command|code|prompt|header) injection|XSS|SSRF|CSRF|path traversal|privilege escalation|auth(?:entication|orization)? bypass|(?:leaks?|exposes?|exposed) (?:[\w-]+ ){0,3}(?:secrets?|credentials?|tokens?|passwords?|api keys?))\b/i, "can let someone in or leak a secret"],
  [/\b(?:data loss|los(?:es|ing|t) (?:[\w-]+ ){0,3}(?:data|rows?|records?|messages?|events?|changes|files?|updates|writes|entries)|corrupt(?:s|ed|ing|ion)?|silently (?:drop(?:s|ped)?|los(?:es|t)|discard(?:s|ed)?|delete[sd]?|overwrit(?:es|ten)|truncate[sd]?))\b/i, "can lose or damage data"],
  [/\b(?:segfaults?|segmentation fault|SIGSEGV|SIGABRT|core dump(?:ed|s)?|panics?|crash(?:es|ed|ing)?|crashloop\w*|restart loop)\b/i, "brings the program down"],
  [/\b(?:deadlocks?|hangs?|hung|freez(?:es|ing)|frozen|infinite(?:ly)? (?:loops?|recursion|recurs\w*)|stuck (?:forever|indefinitely|in)|never (?:returns|finishes|completes|terminates))\b/i, "makes it stop responding"],
  [/\b(?:memory leaks?|leaks? (?:memory|goroutines?|connections?|file (?:descriptors?|handles?)|threads?)|out of memory|OOM(?:s|[- ]?killed)?|unbounded (?:memory|growth))\b/i, "uses up memory or connections until something breaks"],
  [/\b(?:(?:wrong|incorrect|invalid) (?:[\w-]+ )?(?:results?|values?|answers?|outputs?|totals?|counts?|gradients?|predictions?|numbers?|data)|(?:returns?|gives?|computes?|produces?|writes?|reports?) (?:the )?(?:wrong|incorrect))\b/i, "gives a wrong answer that looks right"],
  [/\bsilently (?:skip(?:s|ped)?|ignore[sd]?|swallow(?:s|ed)?|fail(?:s|ed)?|succeeds?|return(?:s|ed)?)\b/i, "goes wrong without telling anyone"],
  [/\bregression\b(?! (?:tests?|model|trees?|line|coefficients?|analysis|task|loss|head|suite))|\b(?:broken|stopped working|no longer works?|fails?|broke) (?:since|after (?:upgrading|updating)|in) v?\d+\.\d+/i, "worked before and stopped working"],
];

/** Talk about a crash that isn't one: a request to handle it, a page about it, a test for it, or the fix for it. */
const NOT_HARM = /\b(?:add|support|allow|improve|document|proposal|refactor|clean ?up|fuzz|evaluate|investigate|tests? for|avoid|prevent)\b[^:]{0,60}$/i;
const NOT_HARM_AFTER = /^\W*(?:fix(?:es)?|risks?|protections?|checks?|guards?|prevention|tests?|handling|handlers?|detection|reports?|reporting|reporters?|logs?|recovery|messages?)\b/i;
const harmIn = (title: string) => HARM.findIndex(([says]) => { const m = says.exec(title); return m && !NOT_HARM.test(title.slice(0, m.index)) && !NOT_HARM_AFTER.test(title.slice(m.index + m[0].length)); });
const plain = (title: string) => title.replace(/`[^`]*`/g, (m) => " ".repeat(m.length));

/** Why this issue is among the most critical, or null. */
export function criticalBecause(issue: Pick<ScoutIssue, "title" | "labels">, kind = issueKind(issue)): Critical | null {
  // Someone can want a feature urgently, and a label for that isn't about anyone being hurt.
  if (kind === "feature" || kind === "docs" || kind === "question" || kind === "try") return null;
  const urgent = issue.labels.find((l) => URGENT_LABEL.test(l) || SECURITY_LABEL.test(l));
  const title = plain(issue.title);
  const at = harmIn(title);
  if (at >= 0) {
    const [says, harm] = HARM[at]!, said = `the title says “${says.exec(title)![0]}”: it ${harm}.`;
    return { short: harm, because: urgent ? `Labelled ${urgent}, and ${said}` : said.replace(/^t/, "T") };
  }
  if (urgent) return { short: `labelled ${urgent}`, because: `Maintainers labelled it ${urgent}.` };
  const back = issue.labels.find((l) => REGRESSION_LABEL.test(l));
  return back ? { short: "worked before and stopped working", because: `Labelled ${back}: it worked before and stopped working.` } : null;
}

const TOP_LABEL = /\b(?:critical|blocker|showstopper|urgent|p?0|s0|security|vulnerability)\b/i;
/** How bad it sounds, plus what the maintainers think: their top label beats any title, a lesser one only the milder harm. */
function weight(issue: Pick<ScoutIssue, "title" | "labels">): number {
  const harm = harmIn(plain(issue.title));
  const labels = issue.labels.filter((l) => URGENT_LABEL.test(l) || SECURITY_LABEL.test(l));
  return (labels.some((l) => TOP_LABEL.test(l)) ? 10 : labels.length ? 3.5 : 0) + (harm < 0 ? 0 : HARM.length - harm);
}

/** At most this many go to the page; the newest activity first when a project has more. */
export const MAP_SIZE = 300;

/** The whole list, most critical first, then the ones people react to and talk about. */
export function issueMap(scored: ScoredIssue[]): MapIssue[] {
  const newest = scored.length > MAP_SIZE ? [...scored].sort((a, b) => b.issue.updatedAt.localeCompare(a.issue.updatedAt)).slice(0, MAP_SIZE) : [...scored];
  const talk = (i: ScoutIssue) => (i.reactions ?? 0) * 2 + i.comments;
  return newest
    .map((s) => ({ s, critical: criticalBecause(s.issue, s.features.kind) }))
    .sort((a, b) => Number(Boolean(b.critical)) - Number(Boolean(a.critical))
      || (a.critical && b.critical ? weight(b.s.issue) - weight(a.s.issue) : 0)
      || talk(b.s.issue) - talk(a.s.issue)
      || b.s.issue.number - a.s.issue.number)
    .map(({ s: { issue, features, pickable, reasons }, critical }) => ({
      number: issue.number, title: issue.title, url: issue.url, kind: features.kind, labels: issue.labels.slice(0, 3),
      comments: issue.comments, reactions: issue.reactions ?? 0, updatedAt: issue.updatedAt, critical, wanted: worthOf(issue, features.kind).short,
      held: pickable ? null : (reasons[0]?.text ?? null),
      unread: pickable && issue.comments > 0 && issue.commentBodies === undefined,
    }));
}
