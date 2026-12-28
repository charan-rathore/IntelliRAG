/**
 * Projects that suit what someone says they know, and what we measured about
 * the one they named. The order says how well the work matches and whether
 * strangers get merged there. It says nothing about anyone's chances.
 */
import ORGS from "./orgs.json";

export type Org = { name: string; slug: string; about: string; tech: string[]; topics: string[]; years: number; ideas: string | null; repo?: string; lang?: string | null; people?: number };
export const orgs = ORGS as Org[];
/** When the counts of merged work were taken, and the days they cover. */
export const COUNTED = { on: "25 December 2026", days: 60 };

type Skill = { name: string; said: RegExp; is: (o: Org) => boolean };
const tech = (re: RegExp) => (o: Org) => o.tech.some((t) => re.test(t)), lang = (l: RegExp, t = l) => (o: Org) => l.test(o.lang ?? "") || tech(t)(o), topic = (re: RegExp) => (o: Org) => o.topics.some((t) => re.test(t));
const any = (...f: Array<(o: Org) => boolean>) => (o: Org) => f.some((x) => x(o));
export const SKILLS: Skill[] = [
  { name: "React", said: /\breact(?:\.?js)?\b|\bmern\b|\bnext\.?js\b/i, is: tech(/^react/) }, { name: "JavaScript", said: /\bjavascript\b|\bjs\b|\bnode(?:\.?js)?\b|\bmern\b|\bmean\b|\bexpress\b|\bvue\b|\bangular\b|\bfull[- ]?stack\b|\bfront[- ]?end\b|\bhtml\b|\bcss\b/i, is: lang(/^(?:JavaScript|TypeScript|Vue|Svelte)$/, /^(?:javascript|typescript|node|react|vue|angular)/) },
  { name: "TypeScript", said: /\btypescript\b|\bts\b/i, is: lang(/^TypeScript$/, /^typescript/) }, { name: "web development", said: /\bweb ?(?:dev\w*|apps?)?\b|\bfull[- ]?stack\b/i, is: any(topic(/^web/), lang(/^(?:JavaScript|TypeScript|PHP)$/, /^(?:react|javascript|django|php)/)) },
  { name: "Python", said: /\bpython\b|\bdjango\b|\bflask\b|\bfastapi\b|\bnumpy\b|\bpandas\b|\bsklearn\b|\bscikit/i, is: lang(/^(?:Python|Jupyter Notebook|Cython)$/, /^python/) },
  { name: "machine learning", said: /\bmachine learning\b|\bdeep learning\b|\bml\b|\bai\b|\bartificial intelligence\b|\bpytorch\b|\btensorflow\b|\bllms?\b|\bnlp\b|\bcomputer vision\b/i, is: any(topic(/artificial intelligence|machine learning|deep learning|computer vision/), tech(/pytorch|tensorflow|machine learning|^ai$|artificial/)) },
  { name: "data", said: /\bdata (?:science|scientist|engineer\w*|analy\w*)\b|\betl\b|\bpandas\b/i, is: any(topic(/^data|statistic|visuali[sz]ation/), tech(/pandas|numpy|jupyter/)) },
  { name: "Java", said: /\bjava\b(?!\s*script)|\bspring(?: ?boot)?\b/i, is: lang(/^Java$/, /^java$/) }, { name: "Kotlin", said: /\bkotlin\b/i, is: lang(/^Kotlin$/, /^kotlin/) }, { name: "Android", said: /\bandroid\b|\bapp dev\w*/i, is: any(tech(/android|flutter|kotlin/), lang(/^(?:Kotlin|Dart)$/)) }, { name: "Flutter", said: /\bflutter\b|\bdart\b/i, is: lang(/^Dart$/, /flutter|dart/) }, { name: "Swift", said: /\bswift\b|\bios\b/i, is: lang(/^Swift$/, /^(?:swift|ios)/) },
  { name: "C++", said: /\bc\+\+|\bcpp\b/i, is: lang(/^C\+\+$/, /c\+\+/) }, { name: "C", said: /\bc\b(?!\+|#)(?= |,|$|\/)/i, is: lang(/^C$/, /^c(?:$|\/)/) }, { name: "Rust", said: /\brust\b/i, is: lang(/^Rust$/, /^rust/) }, { name: "Go", said: /\bgolang\b|\b(?:in|know|learn(?:ing)?|use|with) go\b|\bgo (?:lang\w*|developer|programming)\b/i, is: lang(/^Go$/, /^go(?:lang)?$/) },
  { name: "PHP", said: /\bphp\b|\blaravel\b/i, is: lang(/^PHP$/, /^php/) }, { name: "Ruby", said: /\bruby\b|\brails\b/i, is: lang(/^Ruby$/, /^ruby/) }, { name: "Haskell", said: /\bhaskell\b/i, is: lang(/^Haskell$/, /haskell/) }, { name: "Julia", said: /\bjulia\b/i, is: lang(/^Julia$/, /^julia/) },
  { name: "cloud and DevOps", said: /\bkubernetes\b|\bk8s\b|\bdocker\b|\bdevops\b|\bcloud\b/i, is: any(topic(/infrastructure and cloud|kubernetes|cloud/), tech(/kubernetes|docker/)) }, { name: "security", said: /\bsecurity\b|\bcyber\w*|\bhacking\b|\bctf\b/i, is: topic(/^security|fuzz|cryptograph/) }, { name: "databases", said: /\bdatabases?\b|\bsql\b|\bdbms\b/i, is: any(topic(/database|storage/), tech(/^databases?$|rocksdb|postgres/)) },
  { name: "systems", said: /\bsystems? programming\b|\boperating systems?\b|\bkernel\b|\blinux\b|\bdistributed systems?\b|\bcompilers?\b|\blow[- ]level\b/i, is: any(topic(/operating system|programming languages|compiler|kernel/), tech(/linux|llvm|kernel/)) }, { name: "science", said: /\bbiolog\w*|\bphysics\b|\bchemi\w*|\bastro\w*|\bmedic\w*|\bscien(?:ce|tific)\b(?<!data science)|\bbioinformatics\b/i, is: topic(/science and medicine|bio|physic|chemi|astro|medic/) },
  { name: "games and graphics", said: /\bgames?\b|\bgraphics\b|\b3d\b|\bunity\b|\banimation\b/i, is: any(topic(/game|graphic|3d|media/), tech(/opengl|vulkan|blender/)) }, { name: "hardware", said: /\bembedded\b|\brobot\w*|\bhardware\b|\bfpga\b|\biot\b|\bdrones?\b/i, is: topic(/robot|embedded|hardware|fpga|drone|iot/) },
];
export const skillsIn = (text: string) => SKILLS.filter((s) => s.said.test(text));

const plain = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
/** Names too ordinary to spot in a sentence on their own. */
const ORDINARY = new Set(["data", "open", "science", "project", "learning", "the", "gnu", "apache", "processing", "learning unlimited"]);
function handles(o: Org): string[] {
  const full = plain(o.name.replace(/\(.*?\)/g, "")), short = plain(o.name.replace(/\(.*?\)/g, "").replace(/\b(?:foundation|project|organi[sz]ation|association|initiative|software|community|toolkit|inc|ltd|the|e\.?v\.?)\b/gi, "")), inside = [...o.name.matchAll(/\(([^)]{2,14})\)/g)].map((m) => plain(m[1]!)), repo = plain(o.repo?.split("/")[0] ?? "");
  return [...new Set([full, short, ...inside, repo, short.replace(/ /g, "")])].filter((h) => h.length > 2 && !ORDINARY.has(h));
}
let known: Array<{ org: Org; handle: string }> | null = null;
/** Organisations somebody mentions, as they'd write them: "sugar labs", "mifos", "D4CG". */
export function named(text: string): Org[] {
  known ??= orgs.flatMap((org) => handles(org).map((handle) => ({ org, handle }))).sort((a, b) => b.handle.length - a.handle.length);
  let t = ` ${plain(text)} `; const out: Org[] = [];
  for (const k of known) if (t.includes(` ${k.handle} `)) { t = t.replace(` ${k.handle} `, " · "); if (!out.includes(k.org)) out.push(k.org); }
  return out.slice(0, 4);
}

export type Fit = { org: Org; why: string[] };
const list = (a: string[]) => a.join(", ").replace(/, ([^,]*)$/, " and $1");
export const YEARS = ["", "New in 2026", "Took part in 2 of the last 3 years", "Took part in each of the last 3 years"];
/** What we know about one, in the order it matters to a newcomer. */
export function facts(o: Org, skills: Skill[] = []): string[] {
  const hit = skills.filter((s) => s.is(o)).map((s) => s.name);
  return [...(hit.length ? [`Uses ${list(hit.slice(0, 3))}`] : []), ...(o.people !== undefined ? [o.people ? `${o.people} ${o.people === 1 ? "person" : "people"} from outside the team got work merged in ${o.repo} in ${COUNTED.days} days` : `Nobody from outside the team got work merged in ${o.repo} in ${COUNTED.days} days`] : ["It doesn't take changes on GitHub, or we couldn't find where, so we have no count of who gets merged"]), YEARS[o.years]!];
}
export function fits(text: string, most = 3): { skills: string[]; found: Fit[] } {
  const skills = skillsIn(text);
  // Without knowing what someone can do, any list would be a guess. The page asks instead.
  if (!skills.length) return { skills: [], found: [] };
  const score = (o: Org) => {
    const hit = skills.filter((s) => s.is(o)).length;
    if (!hit) return 0;
    // Fifty strangers merged isn't ten times friendlier than five, and a place where three people get in is still a door.
    return (3 * hit) / skills.length + (skills.some((s) => s.is(o) && new RegExp(`^${s.name.replace(/[^\w]/g, "\\$&")}$`, "i").test(o.lang ?? "")) ? 1 : 0) + Math.min(2, Math.log2(1 + (o.people ?? 0)) / 2) + (o.years === 3 ? 1 : o.years === 2 ? 0.4 : 0);
  };
  const found = orgs.filter((o) => (o.people ?? 0) >= 3).map((org) => ({ org, n: score(org) })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n || (b.org.people ?? 0) - (a.org.people ?? 0)).slice(0, most).map(({ org }) => ({ org, why: facts(org, skills) }));
  return { skills: skills.map((s) => s.name), found };
}
