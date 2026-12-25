/** Everything the page shows for one newcomer's question, decided in one place so the evaluation and the page can't differ. */
import { facts, fits, named, skillsIn, type Fit, type Org } from "./fits";
import type { Guide } from "./guides";
import { sayFor, startAsked } from "./start";

export type StartAnswer =
  /** About an organisation they named. */
  | { kind: "org"; orgs: Array<{ org: Org; verdict: string; why: string[] }>; also: Guide[] }
  | { kind: "guide"; guide: Guide; say: string; fits: Fit[]; skills: string[]; /** Ask what they know before suggesting anything. */ askSkills: boolean; also: Guide[] }
  /** Not sure enough to answer for them. */
  | { kind: "which"; also: Guide[] }
  | { kind: "none" };

/** What the count means for someone about to spend a month there. */
export function verdict(o: Org): string {
  if (o.people === undefined) return "We can't tell from GitHub. Ask in their channel how new people usually get started.";
  if (o.people >= 10) return "Yes, newcomers get merged here often.";
  if (o.people >= 3) return "Yes, newcomers do get merged here.";
  if (o.people >= 1) return "Maybe. Few newcomers got merged lately, so say hello before you invest weeks.";
  return "Ask first. Nobody new got merged in its main repository lately, though the work may happen in another one.";
}
/** Questions an organisation's record can settle. "How do I contact Jitsi's mentors?" isn't one. */
const ABOUT_THEM = new Set(["choose", "org-dropped", "free-issue", "start", "language", "good-enough"]);

export function answerStart(question: string, now = Date.now()): StartAnswer {
  const orgs = named(question), asked = startAsked(question), also = asked ? (asked.sure ? asked.others : asked.others) : [];
  if (orgs.length && (!asked || !asked.sure || ABOUT_THEM.has(asked.guide.id))) {
    const skills = skillsIn(question);
    return { kind: "org", orgs: orgs.map((org) => ({ org, verdict: verdict(org), why: facts(org, skills) })), also: asked?.sure ? [asked.guide, ...also] : also };
  }
  if (!asked) return { kind: "none" };
  if (!asked.sure) return { kind: "which", also };
  const f = asked.guide.fits ? fits(question) : { skills: [], found: [] };
  return { kind: "guide", guide: asked.guide, say: sayFor(asked.guide, now), fits: f.found, skills: f.skills, askSkills: !!asked.guide.fits && !f.found.length, also };
}
