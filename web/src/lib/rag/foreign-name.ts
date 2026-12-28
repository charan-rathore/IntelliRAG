/**
 * Names the question brings that the source has never heard of.
 *
 * "Support deno", "how connect to twemproxy": the one word that matters is a
 * name, and it isn't in the README. The other words ("support", "connect")
 * are, so passages clear the gate. A person sees the name first.
 *
 * A word counts as a foreign name only when it is absent from the source, is
 * not everyday English ("feasible" is absent from a README and means nothing),
 * and is not a typo of a word the source does use ("pipeling"). Measured on
 * real issue titles in eval/real-questions.
 */
import { askedPart, isEverydayStem } from "./everyday-words";
import { contentTokens, levenshtein } from "./text";

/** Shop talk that a word list of English misses and that names nothing by itself. */
const SHOP_TALK = new Set(
  contentTokens("config configs repo repos readme docs doc github gitlab dev prod app apps api apis sdk cli url urls faq todo impl param params arg args env var vars async sync lib libs util utils util info admin auth db ui ux os id ids json xml html css http https js ts npm yarn pnpm runtime timeout timeouts backend frontend codebase codepath callback callbacks boolean enum regex stdout stderr stdin localhost middleware metadata namespace namespaces refactor autocomplete screenshot changelog workflow workflows eslint typescript javascript python java golang rust linux macos windows docker kubernetes postgres mysql redis aws gcp azure"),
);

/**
 * Of those, the ones that are products. "Is there a TypeScript example?" only
 * mentions one. "Does it support kubernetes?" and "does it run on windows?"
 * ask about it, and a source that never says the word has no answer.
 */
const PRODUCTS = "eslint typescript javascript python java golang rust linux macos windows docker kubernetes postgres mysql redis aws gcp azure github gitlab";
const ASKS_ABOUT = new RegExp(`\\b(?:support(?:s|ed|ing)?(?: for)?|compatible with|(?:work|run|deploy)(?:s|ing)? (?:with|on|in|inside|under|to)|(?:connect|integrat)\\w* (?:to|with)) (?:an? |the )?(${PRODUCTS.replaceAll(" ", "|")})\\b`, "gi");
/** "Which python version do I need?" is about Python however it's typed. */
const WHICH = new RegExp(`\\b(?:which|what)(?: versions? of)? (${PRODUCTS.replaceAll(" ", "|")})(?: versions?\\b|(?= (?:is|are|do|does|can|should)\\b))`, "gi");

export function foreignNames(question: string, vocab: ReadonlySet<string>): string[] {
  const out: string[] = [];
  for (const [, product] of [...question.matchAll(ASKS_ABOUT), ...question.matchAll(WHICH)]) if (contentTokens(product!).every((t) => !knows(t, vocab))) out.push(product!);
  for (const [word] of askedPart(question).matchAll(/[A-Za-z][A-Za-z0-9]*(?:[-_.][A-Za-z0-9]+)*/g)) {
    const tokens = contentTokens(word).filter((t) => t.length >= 4 && !/\d/.test(t));
    if (tokens.some((t) => !SHOP_TALK.has(t) && !ordinary(t) && !knows(t, vocab))) out.push(word);
    // "react-native": two everyday words that make a name, and the source has neither.
    else if (word.includes("-") && tokens.length > 1 && tokens.every((t) => !SHOP_TALK.has(t) && !knows(t, vocab))) out.push(word);
  }
  return [...new Set(out)];
}

/**
 * "Who won the world cup" shares one word with a README that says "real world".
 * When a question has three or more words that carry meaning and the source
 * knows only one of them, the one it knows is a coincidence. Returns the last
 * word it doesn't know, which in English is usually the thing being asked about.
 */
export function otherSubject(question: string, vocab: ReadonlySet<string>): string[] {
  // "Mutually exclusive option" asks about two things, not three: how something is done isn't a subject.
  const asked = [...new Set(contentTokens(askedPart(question).replace(/\b\w{4,}ly\b/gi, " ")))].filter((t) => t.length >= 3);
  const unknown = asked.filter((t) => !SHOP_TALK.has(t) && !knows(t, vocab));
  return asked.length >= 3 && asked.length - unknown.length <= 1 ? unknown.slice(-1) : [];
}

/** Everyday English, or an everyday word with a prefix on it ("unpause", "reorder"). */
const ordinary = (t: string) => {
  const rest = t.replace(/^(?:re|un|non|pre|de|sub|auto|multi)/, "");
  // How something is done ("atomically") is never what it's called.
  return isEverydayStem(t) || (t.length > 6 && t.endsWith("ly")) || (rest !== t && rest.length >= 4 && isEverydayStem(rest));
};

/**
 * The word itself, another form of it ("queued" for "queue"), or a typo of it.
 * Sharing a beginning isn't enough: "AsyncLocalStorage" isn't "async".
 */
function knows(token: string, vocab: ReadonlySet<string>): boolean {
  if (vocab.has(token)) return true;
  const reach = token.length >= 7 ? 2 : token.length >= 5 ? 1 : 0;
  for (const w of vocab) {
    if (w[0] !== token[0] || w.length < 4 || Math.abs(w.length - token.length) > 4) continue;
    if (w.startsWith(token) || token.startsWith(w)) return true;
    if (Math.abs(w.length - token.length) <= reach && levenshtein(token, w) <= reach) return true;
  }
  return false;
}
