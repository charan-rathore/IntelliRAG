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

export function foreignNames(question: string, vocab: Set<string>): string[] {
  const out: string[] = [];
  for (const [word] of askedPart(question).matchAll(/[A-Za-z][A-Za-z0-9]*(?:[-_.][A-Za-z0-9]+)*/g)) {
    const tokens = contentTokens(word).filter((t) => t.length >= 4 && !/\d/.test(t));
    if (tokens.some((t) => !SHOP_TALK.has(t) && !ordinary(t) && !knows(t, vocab))) out.push(word);
    // "react-native": two everyday words that make a name, and the source has neither.
    else if (word.includes("-") && tokens.length > 1 && tokens.every((t) => !SHOP_TALK.has(t) && !knows(t, vocab))) out.push(word);
  }
  return [...new Set(out)];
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
function knows(token: string, vocab: Set<string>): boolean {
  if (vocab.has(token)) return true;
  const reach = token.length >= 7 ? 2 : token.length >= 5 ? 1 : 0;
  for (const w of vocab) {
    if (w[0] !== token[0] || w.length < 4 || Math.abs(w.length - token.length) > 4) continue;
    if (w.startsWith(token) || token.startsWith(w)) return true;
    if (Math.abs(w.length - token.length) <= reach && levenshtein(token, w) <= reach) return true;
  }
  return false;
}
