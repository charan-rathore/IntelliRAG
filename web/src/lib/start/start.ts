/**
 * Tells a newcomer's question from a question about a repository, and finds
 * the guide that answers it. No model: the words that matter are compared with
 * the ways people have really asked each thing. When nothing is close enough it
 * says so, and the question goes to the repository as it always did.
 */
import { GUIDES, type Guide } from "./guides";

/** One spelling per idea, so "how to pick an org" meets "choose the right organisation". */
const SAME: Array<[RegExp, string]> = [
  [/\bgoogle(?:'s)? summer of code\b|\bsummer of code\b|\bg\s?soc\b/g, " gsoc "], [/\bopen[- ]?source\b|\boss\b/g, " opensource "], [/\bpull[- ]?requests?\b|\bmerge requests?\b|\bprs?\b/g, " pr "], [/\bgood first issues?\b/g, " goodissue issue "],
  [/\borgani[sz]ations?\b|\borgs?\b/g, " org "], [/\brepositor(?:y|ies)\b|\brepos?\b|\bcode ?bases?\b/g, " repo "], [/\b(?:beginners?|newbies?|newcomers?|fresh(?:er|ie)s?|noobs?|begginers?|begineers?)\b/g, " beginner "],
  [/\b(?:choose|choosing|pick(?:ing)?|select(?:ing)?|shortlist(?:ing)?|decide|deciding|suggest|recommend)\b/g, " choose "], [/\b(?:cgpa|gpa|grades?|marks|percentage)\b/g, " grades "], [/\b(?:dsa|data structures?(?: and algorithms?)?|leetcode|competitive programming)\b/g, " dsa "],
  [/\b(?:stipend|paid|salary|money|earn|payment)\b/g, " pay "], [/\b(?:ai|a\.i\.|chat ?gpt|gpt|claude|copilot|cursor|gemini|llms?)\b/g, " ai "], [/\b(?:slack|discord|zulip|irc|mailing list|gitter|matrix)\b/g, " chat "], [/\b(?:maintainers?|mentors?|reviewers?)\b/g, " mentor "],
  [/\b(?:last date|deadline|timeline|due date|when)\b/g, " when "], [/\b(?:register|registration|sign ?up|enrol+|participate|application|applying|applied|apply)\b/g, " apply "], [/\b(?:afraid|scared|terrified|nervous|fear|anxious|judged|judg(?:e)?ment)\b/g, " afraid "],
  [/\b(?:rejected|declined|not accepted|got closed|was closed|closed without)\b/g, " rejected "], [/\b(?:conflicts?|rebase|out of date|behind|outdated|sync)\b/g, " conflict "], [/\b(?:taken|claimed|already working|occupied)\b/g, " taken "], [/\b(?:assign(?:ed|ment)?|claim)\b/g, " assign "],
  [/\b(?:comment|message|introduce|introduction)\b/g, " say "], [/\b(?:understand|figure out|read|navigate|explore)\b/g, " understand "], [/\b(?:docs?|documentation|readme|typos?)\b/g, " docs "], [/\b(?:set ?up|install|running locally|run locally|build errors?|local environment)\b/g, " setup "],
  [/\b(?:eligible|eligibility|qualify|criteria)\b/g, " eligible "], [/\b(?:working professional|employee|full[- ]time job|graduated|passed out)\b/g, " professional "], [/\b(?:late|enough time|days left|months? left|remaining time)\b/g, " late "],
  // Hindi in Latin letters, the way it's typed under videos.
  [/\b(?:kaise|kese)\b/g, " how "], [/\b(?:kya)\b/g, " what "], [/\b(?:kab)\b/g, " when "], [/\b(?:kaha|kahan)\b/g, " where "], [/\b(?:kitne|kitna|kitni)\b/g, " how many "], [/\b(?:shuru|start(?:ed|ing)?|begin|get into)\b/g, " start "], [/\b(?:karna|karu|karun|kare|karein|kar|hai|ho|gya|gaya|ke|ki|ka|ko|me|mein|se|bhaiya|bhai|sir|mam|ma'am|bro|hey|hello|hi|please|pls|plz|thanks|thank you)\b/g, " "],
];
const STOP = new Set("a an the and or of to in on for with by is are be was it its this that these those my your our we i im me you they he she so if then than as at from up can could should would will do does did how what which who whose where why there any some have has had get got give gives given need want like just also not no yes am been being about into out one ones very really much more most make makes made tell know don t s ve m re d ll didn doesn isn aren guys video using use used thing things right best good".split(" "));
const stem = (w: string) => (w.length > 5 ? w.replace(/(?:ing|ed|es|s)$/, "") : w.length > 3 ? w.replace(/s$/, "") : w);

export function words(text: string): string[] {
  let t = ` ${text.toLowerCase().replace(/[\u2018\u2019]/g, "'")} `;
  for (const [re, to] of SAME) t = t.replace(re, to);
  return [...new Set(t.split(/[^\p{L}\p{N}+#]+/u).filter((w) => w && !STOP.has(w)).map(stem))];
}

/**
 * The words that settle it. "Proposal" is about the proposal whatever else is
 * in the sentence, and "7th sem, can I" is about being allowed. The first one
 * that fits wins, so the narrow ones come first.
 */
const CUES: Array<[id: string, RegExp]> = [
  ["proposals", /\b(?:how many|two|2|multiple|more than one|several|max\w*|3|three)\b.*\b(?:proposals?|(?:orgs?|organi[sz]ations?)\b.*\bappl)|\bhow many (?:orgs?|organi[sz]ations?)\b.*\b(?:apply|submit)/],
  ["how-many-prs", /\bhow many (?:prs?|pull requests?|issues?|contributions?|commits?)\b|\b(?:previous|prior|any) (?:open[- ]?source )?contributions? (?:is |are )?(?:necessary|needed|required|compulsory|mandatory)|\bwithout (?:any )?contribut/],
  ["ai", /\b(?:use|using|used|allow\w*|generated|written|write|help of|se hi|with)\b.*\b(?:ai|chat ?gpt|claude|copilot|cursor|gemini|llms?)\b|\b(?:ai|chat ?gpt|claude|copilot|cursor|llms?)\b.*\b(?:allow\w*|generated|write|se hi|use|proposal|banned|policy|reject\w*)\b/],
  ["proposal", /\bproposals?\b(?!.*\b(?:last date|deadline|when)\b)/],
  ["grades", /\b(?:cgpa|gpa|grades?|marks|percentage|tier[- ]?[123]|college matter|branch matter|non[- ]cs|not from (?:cs|computer))\b/],
  ["pay", /\b(?:stipend|paid|salary|how much money|get money|resume|cv|is (?:it|gsoc) (?:a job|an internship))\b/],
  ["time-left", /\b(?:too late|late now|am i late|still (?:time|possible|get in|make it)|enough time|time (?:is )?(?:enough|sufficient|left)|(?:days?|weeks?|months?) (?:left|enough|sufficient|remaining)|how (?:early|many months|many weeks)|start (?:preparing|preparation)|prepar\w* (?:for|of) (?:gsoc|google|summer)|time\b.*\bprepar\w*)\b/],
  ["hours", /\bhow (?:many hours|much time)\b.*\b(?:week|day|take|need|require|spend|commit)|\balong with (?:my )?(?:job|college|internship|studies|exams?)\b|\bhow long is\b/],
  ["org-dropped", /\b(?:not (?:appear\w*|selected|listed|coming|participat\w*)|which (?:orgs?|organi[sz]ations?) (?:will|are going|come)|every year|get selected (?:again|next year)|list of (?:orgs?|organi[sz]ations?)|(?:orgs?|organi[sz]ations?) (?:list|the list)|(?:didn'?t|doesn'?t|does not|did not|repeat\w*|won'?t) (?:their |there )?(?:participat\w*|come|return|take part)|will come this year|repeat\b.*\bparticipat\w*|any (?:orgs?|organi[sz]ation))\b/],
  ["dates", /\b(?:last date|deadline|timeline|due date|when (?:can|does|do|will|is|are|to)|registrations? (?:is |are |has )?(?:clos\w*|open\w*|start\w*|date|over)|announce\w*|kab)\b/],
  ["language", /\b(?:which|what|swift|java|python|c\+\+|rust|golang|javascript|php|kotlin|ruby) (?:programming |tech ?)?(?:language|stack|tech)\b|\b(?:is|are) (?:swift|java|python|c\+\+|rust|go|golang|javascript|php|kotlin|ruby|c) (?:good|enough|fine|okay|useful|worth)|\bwhat (?:should i |to )learn\b/],
  ["good-enough", /\b(?:good enough|not (?:a )?(?:pro|expert|good at|confident|ready)|average|dsa|only know|just know|know (?:only )?(?:the )?basics?|need to know|how much (?:coding|programming)|skills? (?:we|i|do|are|is|should|required|needed)|no prior (?:coding|programming|experience)|upgrad\w* my skills|do you think i can|kya aana chahiye|is it (?:really )?possible)\b/],
  ["apply", /\bwhere (?:can|do|to|should) (?:i |we )?(?:apply|register|submit)\b|\bhow (?:to|do i|can i|do we|does one)\b.*\b(?:apply|register|participate|enrol\w*|get into|crack|get selected)\b|\b(?:selection|application) process\b/],
  ["eligible", /\b(?:eligib\w*|qualif\w*|criteria|age limit|years? old|under 18|diploma|bca|mca|bsc|b\.?com|12th|11th|10th|(?:[1-9](?:st|nd|rd|th) )?sem(?:ester)?\b.*\bappl|school students?|high school|working professional|graduat\w*|pass(?:ed)? ?out|non[- ]?students?|only for students)\b|\bcan (?:i|we|anyone) (?:also |still )?(?:apply|participate|join|take part|give gsoc|do gsoc)\b(?!.*\b(?:more than|two|how)\b)|\bfrom (?:india|pakistan|nepal|bangladesh|sri lanka|nigeria|kenya|iran|russia|ukraine|egypt|china|africa)\b/],
  ["deeper", /\b(?:beyond|bigger|harder|become a maintainer|next level|after my first)\b/],
  ["codebase", /\b(?:understand|read|break down|navigate|trace|figure out|study)\w*\b.*\b(?:code ?bases?|the code|large (?:project|code|repo)\w*|big (?:project|code|repo)\w*|other people'?s code|project structure)\b|\b(?:code ?base|project|repo) is (?:so |too |very )?(?:big|huge|large)|\bwhich file\b/],
  ["where-talk", /\b(?:reach out|contact|message|talk|connect|communicate)\b.*\b(?:mentors?|maintainers?|orgs?|organi[sz]ations?|community)\b|\b(?:slack|discord|zulip|irc|mailing list|gitter|linkedin)\b/],
  ["conflict", /\b(?:merge conflicts?|conflicts? (?:in|with|must)|rebase|sync (?:my|the) fork|behind (?:main|master)|(?:project|repo|main|upstream) (?:is |has been |got |was )?(?:updated|changed)|new update)\b/],
  ["rejected", /\b(?:pr|pull request|contribution)s?\b.*\b(?:rejected|closed|declined|not accepted|not merged)\b/],
  ["no-reply", /\bignor\w*\b.*\b(?:pr|pull request)s?\b|\b(?:no (?:one|body)|nobody|not|never|isn'?t)\b.*\b(?:review\w*|repl\w*|respon\w*)\b|\b(?:ping|follow up with) (?:the )?(?:maintainers?|mentors?)|\bhow long\b.*\breview/],
  ["comment", /\b(?:what|how)\b.*\b(?:comment|say|write|message|introduce)\b.*\b(?:issue|maintainers?|mentors?|community|assign\w*)\b|\bget (?:it |the issue |an issue )?assigned\b/],
  ["taken", /\b(?:some ?(?:one|body)|another|already)\b.*\b(?:assigned|working on)\b.*\b(?:issue|it|bug)\b|\bissue\b.*\bassigned to (?:some|another)/],
  ["ask-first", /\b(?:permission|before (?:i |we )?(?:start\w*|work\w*|open\w*|rais\w*)|directly (?:open|raise|send|make|submit)|without asking|just (?:open|send|raise) a)\b/],
  ["free-issue", /\b(?:find|get|search\w*|look\w* for|where)\b.*\b(?:issues?|bugs?)\b|\b(?:issues?|good first issues?)\b.*\b(?:taken|assigned already|claimed|already (?:has|have))\b/],
  ["afraid", /\b(?:afraid|scared|terrified|nervous|anxious|judged|embarrass\w*|laugh|imposter|impostor|break(?:ing)? (?:something|the project|anything))\b/],
  ["seen", /\b(?:they|mentors?|orgs?|organi[sz]ations?)\b.*\b(?:know|notice|see|find out)\b.*\b(?:contribut\w*|my work|me)\b|\bget noticed\b/],
  ["docs", /\b(?:docs?|documentation|typos?|spelling|readme|non[- ]?code|without (?:writing )?cod\w+)\b/],
  ["choose", /\bfind (?:an? |the |good |right |best |suitable )*(?:orgs?|organi[sz]ations?)\b|\b(?:choos\w*|pick\w*|select\w* (?:an? |the )?(?:right |best |good )?(?:orgs?|organi[sz]ations?|projects?|repos?)|shortlist\w*|(?:which|what|best|right|good|suitable|suggest\w*|recommend\w*|find|finding|are there|target)\b[\w ]{0,24}\b(?:orgs?|organi[sz]ations?|projects?|repos?))\b/],
  ["setup", /\b(?:set ?up|install\w*|build error|local(?:ly)?|run the project|running the project|not running|environment)\b/],
  ["first-pr", /\b(?:raise|open|make|create|send|submit|making|raising)\w*\b.*\b(?:pr|pull request)s?\b|\bhow to (?:fork|push|commit|clone|draft a pr)\b|\bbranch (?:bna|bana|create)\w*/],
  ["words", /\bwhat (?:is|are|does) (?:a |an |the )?(?:fork|branch|pull request|pr|upstream|commit|repo\w*|issue|merge)\b|\bdifference between (?:fork|clone|git)/],
  ["start", /\b(?:where|how) (?:to|do i|should i|can i|do we)\b.*\b(?:start|begin|contribut\w*|get started)\b|\bnew to (?:open[- ]?source|this|github)|\b(?:step by step|from scratch|roadmap|guide me)\b/],
  ["what-is", /\bwhat (?:is|exactly is) (?:gsoc|google summer|this program)|\babout gsoc\b|\bexplain gsoc\b/],
];
/** Nothing but the word itself. */
const JUST_A_WORD = /^what(?:'s| is| are| does| do)? (?:an? |the )?(?:github )?(?:fork|branch|pull request|pr|upstream|merge conflict)s?(?: mean)?(?: (?:in|on) git(?:hub)?)?$/;
/** Subjects near ours that aren't: careers, courses, somebody's desk. */
const ELSEWHERE = /\b(?:internships?|placement|job(?:s)? (?:in|at|for)|professional resume|resume review|perfect career|career in|roadmap (?:on|for|video)(?!.*(?:gsoc|open ?source))|monitor|laptop|followers|github followers|share (?:their|your|his) resume|main language to|institute|editor do you|course link|interview (?:question|prep)|candidates?|learn dsa|started with dsa|build a project)\b/;

/** In nearly every question, so no help in telling them apart. */
const PLAIN = new Set(["gsoc", "opensource", "project", "contribut", "start", "beginner", "student", "work", "new", "org", "apply", "issue", "pr"].map((w) => w));
type Known = { guide: Guide; words: string[] };
let known: { all: Known[]; weight: Map<string, number> } | null = null;
function index() {
  if (known) return known;
  const all = GUIDES.flatMap((guide) => [guide.q, ...guide.asks].map((a) => ({ guide, words: words(a) }))), seen = new Map<string, Set<string>>();
  // A word most guides use ("gsoc", "project") says little about which one is meant.
  for (const k of all) for (const w of k.words) seen.set(w, (seen.get(w) ?? new Set()).add(k.guide.id));
  known = { all, weight: new Map([...seen].map(([w, ids]) => [w, PLAIN.has(w) ? 0.25 : Math.log(1 + GUIDES.length / ids.size)])) };
  return known;
}

/** Words that only come up when someone is talking about joining in, not about what a project does. */
const JOINING = /\bgsoc\b|\bopensource\b|\bpr\b|\bmentor\b|\bproposal\b|\bbeginner\b|\bcontribut|\borg\b|\bgoodissue\b|\bmy first\b|\bdsa\b|\bgrades\b/;
/** "How do I contribute?", asked of a project, has its answer in that project. So has anything that points at it. */
const ITS_OWN = /^(?:how (?:do|can|should) (?:i|we|you)|how to|where (?:do|can) (?:i|we)|can i) (?:contribute|help(?: out)?|send (?:a )?(?:patch|pull request|pr))(?: to (?:it|this|the)\b.*| here)?$/;

export type Found = { guide: Guide; score: number };
export type Asked =
  /** This is the question. */
  | { sure: true; guide: Guide; others: Guide[] }
  /** Close to these, and not close enough to any one of them to speak for the person. */
  | { sure: false; others: Guide[] };

/**
 * What a newcomer is asking. With `repo` set a repository is open, so only a
 * plain match counts and anything that could be about that project is left for
 * it to answer. Null when it's none of ours.
 */
export function startAsked(question: string, opts: { repo?: boolean } = {}): Asked | null {
  const repo = !!opts.repo, plain = question.trim().toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[?!.\s]+$/, "");
  if (!plain) return null;
  const same = GUIDES.find((g) => bare(g.q) === bare(question)); if (same) return { sure: true, guide: same, others: [] };
  if (JUST_A_WORD.test(plain)) return { sure: true, guide: GUIDES.find((g) => g.id === "words")!, others: [] };
  const about = JOINING.test(` ${words(plain).join(" ")} `) || (!repo && /\b(?:code ?base|codebase|fork|issues?|college|coder|coding|apply|project|sem|semester|diploma|late|repos?|contribut\w*|skills?|isme|ai|orgs?|organi[sz]ations?|branch)\b/.test(plain));
  if (!about || (repo && ITS_OWN.test(plain))) return null;
  if (!repo && ELSEWHERE.test(plain) && !/\b(?:gsoc|summer of code|open[- ]?source)\b/.test(plain)) return null;
  // People tell their story first and ask at the end, so each sentence gets a turn, the last one first.
  const parts = plain.split(/[?!.\n]+|,\s+(?=(?:how|what|which|can|should|do|is|when|where)\b)|\b(?:but|so|and)\s+(?=(?:how|what|which|can|should|do|is|when|where|i don'?t)\b)/).map((x) => x.trim()).filter((x) => x.split(/\s+/).length > 2);
  const told = [...new Set([...parts.filter((x) => ASKED.test(x)).reverse(), plain].flatMap((x) => CUES.filter(([, re]) => re.test(x)).map(([id]) => id)))].map((id) => GUIDES.find((g) => g.id === id)!);
  const like = new Map<Guide, number>();
  for (const [x, worth] of [[plain, 1] as const, ...parts.map((x) => [x, 0.95] as const)]) for (const f of closest(x)) like.set(f.guide, Math.max(like.get(f.guide) ?? 0, f.score * worth));
  const near = [...like].sort((a, b) => b[1] - a[1]), [top, best] = near[0] ?? [null, 0];
  if (repo) return top && best >= 0.8 && told[0] === top ? { sure: true, guide: top, others: [] } : null;
  const others = [...new Set([...told, ...near.filter(([, n]) => n >= 0.25).map(([g]) => g)])];
  // A telling word and a likeness that agree, or either one alone when it's strong.
  const pick = top && best >= 0.95 ? top : told[0] ?? (best >= 0.75 ? top : null);
  if (pick && (told.length <= 3 || best >= 0.75)) return { sure: true, guide: pick, others: others.filter((g) => g !== pick).slice(0, 2) };
  return others.length ? { sure: false, others: others.slice(0, 3) } : null;
}

/** Named outright, or something no project could answer about itself. */
const SURELY_OURS = /\b(?:gsoc|g soc|summer of code|cgpa|gpa|lfx mentorship)\b|\bmy first (?:comment|pr|pull request|issue|contribution|open[- ]?source)\b|\b(?:which|what) (?:orgs?|organi[sz]ations?) (?:should|is|are|do|can)\b|\bnew to (?:open[- ]?source|github)\b|\babout open[- ]?source\b|\bopen[- ]?source contributions?\b/;
/** "Does this project take part in GSoC?" is still that project's to answer. */
const POINTS_HERE = /\b(?:this|your|the) (?:project|repo\w*|library|package|tool|org\w*)\b|\bdo you\b|\bdoes it\b|\b(?:to|in|for|with) (?:it|this)$/;
/** On the home page, with a repository open: is this for the newcomers' page instead? */
export function forNewcomers(question: string): boolean {
  const q = question.trim().toLowerCase().replace(/[?!.\s]+$/, "");
  if (POINTS_HERE.test(q)) return false;
  if (SURELY_OURS.test(q) || startAsked(question, { repo: true })) return true;
  return JUST_A_WORD.test(q) || (/\bassigned\b/.test(q) && CUES.some(([id, re]) => id === "taken" && re.test(q)));
}
/** The repository had nothing. If it sounds like a newcomer's question, this is the one to offer. */
export function afterNothing(question: string): Guide | null {
  const a = startAsked(question);
  return a?.sure ? a.guide : null;
}
const ASKED = /\b(?:how|what|which|can|could|should|do|does|is|are|when|where|who|will|any|kaise|kya|kab|sakte|sakta|guide|help|stuck|know|make|am)\b/;
function closest(text: string): Found[] {
  const { all, weight } = index(), asked = words(text), of = (w: string) => weight.get(w) ?? 1.2, best = new Map<Guide, number>();
  const total = asked.reduce((n, w) => n + of(w), 0) || 1;
  for (const k of all) {
    const both = k.words.filter((w) => asked.includes(w)).reduce((n, w) => n + of(w), 0), theirs = k.words.reduce((n, w) => n + of(w), 0) || 1;
    // Covering the known phrasing counts for more than covering the story around it.
    const score = both ? (2.2 * both) / (0.7 * total + 1.5 * theirs) : 0;
    if (score > (best.get(k.guide) ?? 0)) best.set(k.guide, score);
  }
  return [...best].map(([guide, score]) => ({ guide, score }));
}
const bare = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** What to offer under the search box while someone types. With nothing typed, the ones asked most. */
export const FIRST = ["start", "choose", "good-enough", "free-issue", "dates", "codebase"];
export function suggest(typed: string, most = 6, floor = 0.8): Guide[] {
  const t = typed.trim().toLowerCase();
  if (!t) return FIRST.map((id) => GUIDES.find((g) => g.id === id)!).slice(0, most);
  const asked = words(t), last = t.split(/\s+/).at(-1)!, { all, weight } = index(), score = new Map<Guide, number>();
  for (const k of all) {
    let n = 0;
    for (const w of asked) if (k.words.includes(w)) n += weight.get(w) ?? 1;
    // The word being typed isn't finished yet.
    if (last.length > 1 && k.words.some((w) => w.startsWith(last))) n += 0.8;
    if (n > (score.get(k.guide) ?? 0)) score.set(k.guide, n);
  }
  return [...score].map(([g, n]) => ({ g, n: n + (g.q.toLowerCase().includes(t) ? 3 : 0) })).filter((x) => x.n >= floor).sort((a, b) => b.n - a.n).slice(0, most).map((x) => x.g);
}

const APPLY_OPENS = Date.UTC(2027, 2, 15, 18), APPLY_CLOSES = Date.UTC(2027, 2, 30, 18), week = 7 * 864e5;
/** The one answer that depends on the day it's asked. */
export function sayFor(g: Guide, now = Date.now()): string {
  if (g.id !== "time-left") return g.say;
  const weeks = Math.floor((APPLY_OPENS - now) / week);
  if (now > APPLY_CLOSES) return "Applications for 2027 closed on 30 March. Start now for 2028: a year of steady work in one project is the best preparation there is.";
  if (weeks < 1) return "Applications close on 30 March 2027, so it's tight. Choose one project today, say hello, and get one small fix up before you write anything.";
  return `There's still time. Applications open on 15 March 2027, ${weeks} week${weeks === 1 ? "" : "s"} from now. That's ${weeks > 7 ? "enough for a few merged fixes in one project, if you start this week" : "enough for one or two fixes in one project, if you start today"}.`;
}
