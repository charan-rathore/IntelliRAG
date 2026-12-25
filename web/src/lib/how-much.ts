/**
 * "How much memory does it need?" wants an amount. A line without one can
 * share every word of the question and still not answer it, so it isn't given
 * as the answer.
 */
const ASKS = /\bhow (much|many|big|large|long|often|frequently|fast|old)\b/i;
const NUMBER = /\d|\b(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|dozen|hundred|thousand|million|half|once|twice|unlimited|infinite(?:ly)?|forever|never|always|no (?:limit|maximum)|any number|as many|as much|(?:every|each|per|an?|a few|several) (?:\w+ )?(?:second|minute|hour|day|night|week|month|quarter|year|commit|push|request|release|time)s?|hourly|daily|nightly|weekly|monthly|quarterly|yearly|annually|indefinitely|until|instant(?:ly)?|immediate(?:ly)?|continuous(?:ly)?|constantly)\b/i;
/** The 2 in "OAuth2", "v2.1" and "UTF-8" is part of a name. */
const NAMED = /\b[A-Za-z]+-?\d[\w.]*/g;

/** True when an amount was asked for and none of these lines has one. */
export function lacksAmount(question: string, quotes: Array<{ text: string }>): boolean {
  const asked = ASKS.exec(question);
  if (!asked) return false;
  // "`cooldownPeriod` controls how long KEDA waits" has no number, but it names the thing that decides.
  return !quotes.some((q) => NUMBER.test(q.text.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/https?:\S+/g, "").replace(NAMED, "")) || new RegExp(`\\bhow ${asked[1]}\\b`, "i").test(q.text));
}
