/**
 * What the question asks the thing to *do*, when the source has no word for it.
 *
 * "How many times does p-queue retry a failed task?" shares "p-queue", "failed"
 * and "task" with the README, so passages clear the gate. But nothing in the
 * source retries anything, and an answer would be about something else. The
 * verb is the part of the question the source has to know about.
 *
 * People also word an action differently from the docs ("halt" for "pause"),
 * and refusing those is the way this goes wrong. So a verb counts as absent
 * only when neither it nor an everyday synonym appears anywhere in the source.
 * It reads one sentence shape and says nothing about the rest: a miss leaves
 * the gate as it was. Measured in eval/refusals.
 */
import { contentTokens, tokenSetMatches } from "./text";

const WORD = "[A-Za-z][\\w'-]*";
const SUBJECT = `(?:(?:the|a|an|my|our|your|this|that)\\s+${WORD}|${WORD})`;
const ACTION = new RegExp(
  `\\b(?:does|do|did|can|could|should|will|would)\\s+(${SUBJECT})\\s+(?:(?:not|also|ever|still|even|just|only|safely|automatically|actually|always|already)\\s+)*(${WORD})`,
  "gi",
);
/** "Does this README establish…" asks about the text, not about what the thing does. */
const ABOUT_THE_TEXT = /\b(?:readme|docs?|documentation|repo|repository|source|page|guide|article|file|there|one|two|each|every|any|some|many|all)$/i;
/** Verbs that carry no claim of their own: the object says what is asked. */
const LIGHT = new Set(
  ("be is are was have has had do does did get gets give make makes let use using need want try know tell say see find look check keep take put go come happen happens mean means work works " +
   "accept accepts return returns receive expect require provide offer include contain support allow handle describe explain cover differ compare " +
   "seem become help show choose decide determine think avoid ensure a an the to in on of for with and or if my our your its it this that").split(" "),
);
/**
 * After "does" or "will" a verb is in its base form, so a word that can't be
 * one isn't the action: "does time *spent* waiting count", "will new *ones* start".
 */
const NOT_BASE_FORM = /(?:[^s]s|[^e]ed|ing)$|^(?:spent|made|sent|held|kept|built|written|taken|given|left|lost|done|seen|known|shown|chosen)$/;
/** Everyday words for the same action. Any one of them in the source is enough. */
const SAME: string[][] = [
  "pause halt hold stop suspend freeze",
  "resume unpause continue restart start",
  "start begin launch boot kick initialize init",
  "stop end quit exit terminate kill shutdown abort cancel close destroy",
  "cancel abort drop discard interrupt",
  "close disconnect hang destroy quit",
  "clear empty flush purge reset drain wipe",
  "remove delete drop unset erase",
  "add enqueue push append insert submit",
  "throttle limit cap restrict rate",
  "prioritize prioritise priority reorder order rank sort",
  "wait await block delay postpone defer",
  "finish complete settle resolve end",
  "fail error throw reject crash bail",
  "expire ttl timeout",
  "run execute process perform invoke call",
  "loop iterate scan traverse walk",
  "batch pipeline group bulk",
  "install setup set add",
  "configure set option customize customise tune",
  "connect link attach reach",
  "save store persist",
  "load read fetch get retrieve",
  "update change modify edit override set",
  "listen subscribe",
  "monitor observe track watch measure metric",
  "split chunk divide",
  "join merge combine concat",
  "copy clone duplicate",
  "test verify assert",
  "build compile bundle",
  "upgrade migrate update",
  "rename move",
  "convert transform map parse",
].map((g) => g.split(" "));

/**
 * "Does the flat have a gym?", "Is there a parking space?": the thing after
 * the article is what's asked about. One or two words, up to a preposition.
 */
const THING = new RegExp(`\\b(?:have|get|keep|own|include|is there|are there)\\s+(?:a|an|any)\\s+(${WORD})(?:\\s+(${WORD}))?`, "gi");
const JOINS = /^(?:in|on|at|for|to|with|of|from|by|when|if|while|that|which|and|or|after|before|during|per|as|than)$/i;

/** Things a question asks for that the source has no word for. Any known word in the phrase clears it. */
function absentThings(question: string, known: (w: string) => boolean): string[] {
  const out: string[] = [];
  for (const [, a, b] of question.matchAll(THING)) {
    const words = b && !JOINS.test(b) ? [a!, b] : [a!];
    if (words.every((w) => !known(w))) out.push(words.join(" "));
  }
  return out;
}

/** The actions a question asks about, as written. */
export function askedActions(question: string): string[] {

  const verbs: string[] = [];
  for (const [, subject, verb] of question.matchAll(ACTION)) {
    if (ABOUT_THE_TEXT.test(subject!)) continue;
    const v = verb!.toLowerCase();
    if (v.length >= 3 && !LIGHT.has(v) && !NOT_BASE_FORM.test(v)) verbs.push(verb!);
  }
  return [...new Set(verbs)];
}

/** Asked-about actions and things that the source has no word for, nor a common synonym. */
export function absentActions(question: string, vocab: ReadonlySet<string>): string[] {
  const known = (word: string) => {
    const tokens = contentTokens(word);
    return !tokens.length || tokens.some((t) => tokenSetMatches(t, vocab));
  };
  const actions = askedActions(question).filter((verb) => {
    const v = verb.toLowerCase();
    if (known(v)) return false;
    return !SAME.some((group) => group.includes(v) && group.some(known));
  });
  return [...new Set([...actions, ...absentThings(question, known)])];
}
