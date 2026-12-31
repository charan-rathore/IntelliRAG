/**
 * Who is working on an issue, from what people wrote under it.
 *
 * Most projects assign few people, so the thread is the only sign that someone
 * has started. Asking counts, giving it up counts, and an ask from years ago
 * that led nowhere doesn't hold the issue for ever.
 */

export type ThreadComment = { body: string; author?: string; at?: string; maintainer?: boolean };
export type Claim = { by: string | null; /** Named by a maintainer or the project's bot, rather than only asking. */ given?: boolean; /** A maintainer asked them if they want it. */ offered?: boolean; /** Days since that person last wrote here; null when no date is known. */ days: number | null };

/** Days of silence after which an ask no longer holds the issue. Layer5's bot asks "still working on it?" after 30. */
export const CLAIM_DAYS = 30;

const DO = String.raw`(?:work(?:ing)?|continue working|start(?:ing)? work(?:ing)?) on|(?:take|taking|pick|picking)(?! (?:a (?:look|closer|step)|part|note|into|place|advantage|the (?:time|opportunity)|this opportunity))|tackl(?:e|ing)|handl(?:e|ing)|solv(?:e|ing)|(?:give|giving) (?:it|this|that) a (?:try|shot|go)|contribut(?:e|ing) to th(?:is|e) (?:issue|one)`;
/** Saying what they'll do instead of "work on": "I'll open a PR", "I'd like to fix this", "willing to investigate". Not when it hangs on the reader: "happy to investigate if you share logs". */
const MAKE = String.raw`(?:(?:open|submit|send|rais|prepar|creat|mak)(?:e|ing)?|put(?:ting)? (?:up|together)) (?:(?:a|an|the|my|small|quick|draft|focused) )*(?:PR|pull request|patch|fix)\b|(?:fix|implement)(?:ing)? (?:this|it|that)\b|(?:investigat|prototyp)(?:e|ing)\b(?![^.!?\n]{0,60}\b(?:if|once|when) (?:you|someone|anyone)\b)`;
const claims = (DO: string): RegExp[] => [
  new RegExp(String.raw`\bi(?:'d| would)? (?:really |also |still |just )?(?:like|love|want|wanted|wish|be (?:happy|glad|interested|willing|keen)) (?:to |in )(?:\w+ (?:and|or) )?(?:${DO})\b`, "i"),
  new RegExp(String.raw`(?:^|[.!,\n]\s*|\bi(?:'m| am)? (?:\w+ )?)(?:really |very )?(?:interested in|happy to|willing to|glad to|keen to|planning to|going to) (?:${DO})\b`, "i"),
  new RegExp(String.raw`\bi(?:'ll| will) (?:\w+ (?:and|or) )?(?:${DO})\b`, "i"),
  new RegExp(String.raw`\b(?:can|could|may|shall) i (?:please |still |also )?(?:${DO}|(?:be|get) (?:please )?assigned|have (?:this|it))\b`, "i"),
  /\bi(?:'ve| have) (?:already |just )?(?:picked (?:this|it)|picked up this|started (?:working )?on (?:this|it))\b/i,
  /\bi(?:'m| am) (?:already |currently |actively |now )?(?:working on (?:this|it|that|the (?:issue|fix|bug))|on it)\b/i,
  /\bassign(?:ed)?\b[^.?!\n]{0,40}\b(?:to )?me\b(?! know)/i,
];
const ASKS_FOR = claims(DO), CLAIMS = [...claims(`${DO}|${MAKE}`), new RegExp(String.raw`\bi can (?:also |probably )?(?:${MAKE})\b`, "i")];
/** How a few projects do it with a bot: Kubernetes, scikit-learn, pandas and Rust. */
const COMMAND = /^\s*(?:\/assign(?:\s+@?(\S+))?|\/(?:take|claim)|\.?take|@rustbot claim)\s*$/im;
/** A maintainer answering the next person who asks: "@danvau7 is already working on that". */
const POINTS_TO = /@([A-Za-z0-9-]+)\b[^.!?\n]{0,20}\bis (?:already |currently |still )?(?:working on|on it|handling|taking)\b/i;
/** A maintainer keeping it for someone: "@ana, this is yours if you want it", "@ana would you like to take this?". */
const OFFERS_TO = /@([A-Za-z0-9-]+)\b(?:(?!@)[\s\S]){0,200}?(?:\b(?:it|this|this one)(?:'s| is) yours if you\b|\b(?:would|do) you (?:like|want) to (?:take|work on|pick up|have a go|try|send|open)\b|\b(?:are you|if you're) (?:still )?interested in (?:taking|working|sending|fixing)\b)/i;
const GIVES_UP = /^\s*\/unassign\b|\b(?:won't|will not|can't|cannot|not|no longer) (?:be )?(?:able to )?(?:work|working|continue|continuing|take|finish)\b|\bfree(?:ing)? (?:it|this) up\b|\bunassign(?:ing)? (?:me|myself)\b/im;
const OPENS_UP = /\bunassign(?:ing|ed)?\b(?!\s+(?:issue|people|contributors))|\b(?:open(?:ing)? (?:it|this) (?:back )?up|up for grabs|available again)\b/i;
const BOT = /\[bot\]$|^(?:stale|github-actions|k8s-ci-robot|codecov)$/i;

/** What the person wrote themselves: no quotes, code or hidden template text, and straight apostrophes. */
const own = (body: string) => body.replace(/```[\s\S]*?```/g, " ").replace(/<!--[\s\S]*?-->/g, " ").replace(/^\s*>.*$/gm, " ").replace(/[’‘]/g, "'").trim();

const said = (ways: RegExp[]) => (body: string): boolean => { const t = own(body); return !GIVES_UP.test(t) && (COMMAND.test(t) || ways.some((re) => re.test(t))); };
/** In a comment. */
export const claimsWork = said(CLAIMS);
/** In the report itself, where forms ask everybody if they'd send a fix and few do. An offer there is only worth a question (see `offersFix`). */
export const asksForIt = said(ASKS_FOR);

const isLive = (c: Claim) => c.days === null || c.days <= CLAIM_DAYS;

/** Everyone who asked for the issue and hasn't given it up, whoever the project named first, then the most recent. */
export function claimsOn(thread: ThreadComment[], now: Date): Claim[] {
  const open = new Map<string, { by: string | null; at?: string; given?: boolean; offered?: boolean }>();
  thread.forEach((c, i) => {
    if (c.author && BOT.test(c.author)) return;
    const text = own(c.body), who = c.author ?? `#${i}`;
    if (c.maintainer && OPENS_UP.test(text)) return open.clear();
    if (GIVES_UP.test(text)) return void open.delete(who);
    const named = COMMAND.exec(text)?.[1] ?? (c.maintainer ? POINTS_TO.exec(text)?.[1] : undefined);
    if (named) return void open.set(named, { by: named, at: c.at, given: true });
    const offered = c.maintainer ? OFFERS_TO.exec(text)?.[1] : undefined;
    if (offered) return void open.set(offered, { by: offered, at: c.at, given: true, offered: true });
    // Someone who asked and writes again is still at it, whatever they say.
    if (claimsWork(c.body) || open.has(who)) open.set(who, { by: c.author ?? null, at: c.at, given: open.get(who)?.given });
  });
  const days = (at?: string) => (at ? Math.max(0, Math.floor((now.getTime() - Date.parse(at)) / 86_400_000)) : null);
  return [...open.values()].map((c) => ({ by: c.by, days: days(c.at), ...(c.given ? { given: true } : {}), ...(c.offered ? { offered: true } : {}) }))
    .sort((a, b) => Number(isLive(b) && Boolean(b.given)) - Number(isLive(a) && Boolean(a.given)) || (a.days ?? 0) - (b.days ?? 0));
}

const ago = (days: number) => (days === 0 ? "today" : days === 1 ? "yesterday" : days < 60 ? `${days} days ago` : days < 730 ? `${Math.round(days / 30)} months ago` : `${Math.floor(days / 365)} years ago`);

/** Whether the thread shows someone on it now, and the sentence that says so. */
export function whoHasIt(claims: Claim[]): { held: boolean; say: string } | null {
  const last = claims[0];
  if (!last) return null;
  const who = last.by ?? "Someone", more = claims.length > 1 ? ` ${claims.length} people have asked in all.` : "";
  if (last.days === null) return { held: true, say: "Someone in the thread said they're working on it." };
  if (last.given && isLive(last)) return { held: true, say: last.offered ? `A maintainer offered this to ${who} ${ago(last.days)}. If they don't answer, ask in the thread if you can have it.` : `The project gave this to ${who} ${ago(last.days)}.` };
  return isLive(last)
    ? { held: true, say: `${who} asked to take this and last wrote here ${ago(last.days)}.${more}` }
    : { held: false, say: `${who} asked to take this and last wrote here ${ago(last.days)}.${more} Ask in the thread if it's free before you start.` };
}
