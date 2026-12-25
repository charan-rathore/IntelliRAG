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
  /** A name they gave that isn't on Google's list. */
  | { kind: "unlisted"; name: string; also: Guide[] }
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

/** "Is kivy a good choice for GSoC?" and the other ways to ask after one project by name. */
const NAMED = /^(?:is|are|how is|how about|what about|should i (?:choose|pick|join|go (?:for|with)))\s+(.{2,40}?)\s*(?:(?:an? |the )?(?:good|great|nice|right|best|worth|okay|ok|easy|hard|participating|part|in|for)\b.*)?\b(?:gsoc|summer of code)\b/i;
const NOT_A_NAME = /^(?:it|this|that|there|i|we|you|they|google|gsoc|summer|now|age|college|dsa|ai|a|an|the|my|open[- ]?source|cp|competitive programming)\b/i;
/** Python is a language first. "Best org for a Python beginner" isn't about the Python Software Foundation. */
const LANGUAGE = /\bpython\b(?! (?:software foundation|org\w*|foundation)\b)/i;

export function answerStart(question: string, now = Date.now()): StartAnswer {
  const asked = startAsked(question), about = named(question), orgs = about.filter((o) => !(/^python/i.test(o.name) && LANGUAGE.test(question) && (about.length > 1 || (asked?.sure && asked.guide.id !== "org-dropped")))), also = asked ? (asked.sure ? asked.others : asked.others) : [];
  if (orgs.length && (!asked || !asked.sure || ABOUT_THEM.has(asked.guide.id))) {
    const skills = skillsIn(question);
    return { kind: "org", orgs: orgs.map((org) => ({ org, verdict: verdict(org), why: facts(org, skills) })), also: asked?.sure ? [asked.guide, ...also] : also };
  }
  const name = NAMED.exec(question.trim())?.[1];
  if (name && !orgs.length && !NOT_A_NAME.test(name) && !skillsIn(name).length && !(asked?.sure && !ABOUT_THEM.has(asked.guide.id))) return { kind: "unlisted", name, also };
  if (!asked) return { kind: "none" };
  if (!asked.sure) return { kind: "which", also };
  const f = asked.guide.fits ? fits(question) : { skills: [], found: [] };
  return { kind: "guide", guide: asked.guide, say: sayFor(asked.guide, now), fits: f.found, skills: f.skills, askSkills: !!asked.guide.fits && !f.found.length, also };
}
