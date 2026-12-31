import { inEnglish } from "./ask-language";
/**
 * The question without the manners around it.
 *
 * "hey, can someone tell me how do I install it? thanks!" asks what "How do I
 * install it?" asks. Left in, "someone", "tell" and "thanks" are words to
 * search for, and they win: in eval/reworded, one asking in eight came back
 * with a different line than the plain question did. Only what surrounds a
 * question goes. Its own words are never touched, so "hello world example"
 * and "all tasks finish?" stay whole.
 */
const ASKS = "(?:how|what|which|where|when|why|who|whose|if|whether|is|are|was|does|do|did|can|could|should|would|will|has|have|any|explain|describe|show)\\b";
const FRONT: RegExp[] = [
  // A list or quote marker carried along from wherever it was copied.
  /^(?:[-*+>]|\d+[.)])\s+(?=\S+\s)/,
  new RegExp(`^(?:hey+|hi+|hiya|hello|yo|greetings|good (?:morning|afternoon|evening))(?: (?:there|all|everyone|everybody|folks|guys|team|y'?all))?(?:\\s*[,!.:]+\\s*|\\s+(?=${ASKS}))`, "i"),
  // How issue titles are labelled: "[Q] ...", "[Bug]: ...", "Feature request: ...".
  /^\[(?:q|question|bug|help|help wanted|support|feature|feature request|feat|docs?|enhancement|rfc|proposal)\]\s*:?\s*(?=\S)/i,
  /^(?:(?:quick|dumb|stupid|silly|noob|newbie|beginner|simple) )?question\s*[:,.]\s*/i,
  /^(?:sorry|apologies|ok(?:ay)?|so|um+|well|just wondering|please)\s*,\s*/i,
  new RegExp(`^please\\s+(?=(?:tell|show|explain|help|${ASKS}))`, "i"),
  // "I'm new here." says who is asking, not what.
  /^(?:sorry,? )?(?:i['\u2019]?m|i am|we['\u2019]?re|we are) (?:(?:very|quite|pretty|totally|completely|a|an|total|complete|kinda|fairly) )*(?:new|newbie|noob|beginner)\b[^.!?,;]*[.!,;]+\s*(?:so|and|but)?,?\s*(?=\S)/i,
  new RegExp(`^(?:can|could|would|will) (?:someone|somebody|anyone|anybody|you|u)(?: please| kindly)? (?:tell|show|explain to|help|remind) me(?: (?:know|understand|with|out))?,?\\s+(?=${ASKS})`, "i"),
  new RegExp(`^(?:please )?(?:tell|show) me\\s+(?=${ASKS})`, "i"),
  new RegExp(`^(?:does (?:anyone|anybody|someone) know|do you know|(?:i|we)(?: am|['\u2019]?m| was| were|['\u2019]?re)? (?:just )?(?:want(?:ed)? to know|would like to know|need to know|wondering|wonder|trying to (?:figure|find) out)|i['\u2019]?d like to know|any (?:idea|clue)s?)(?: about)?,?\\s+(?=${ASKS})`, "i"),
];
// Thanks needs something before it ("..., thanks"): "How do I say thanks?" is about the word.
export const BACK = /(?:(?:[ \t]*[,.!?;\n-][,.!?;\s-]*(?:many )?(?:thanks|thank you|thx|cheers|ty|please|pls|plz)|\s+(?<!say )(?:please|pls|plz)|\s+(?:thanks|thank you|thx)(?= in advance| a lot| so much))(?: (?:in advance|a lot|so much|very much|everyone|all))?)+[\s.!?]*$/i;
/** Quotation marks or emphasis round the whole of it, not round one word in it. Read from each end: one pattern for both took minutes on a long line of asterisks. */
const OPENS = /^["'\u201c\u201d\u2018\u2019*_`~]{1,3}/, CLOSES = /["'\u201c\u201d\u2018\u2019*_`~]{1,3}([?.!]*)$/;
function unwrapped(q: string): string {
  const open = OPENS.exec(q)?.[0], close = open && CLOSES.exec(q.slice(-40));
  if (!open || !close) return q;
  const inside = q.slice(open.length, q.length - close[0].length).trim();
  return /\s/.test(inside) && !inside.includes(open[0]!) ? inside + close[1]! : q;
}

export function plainQuestion(asked: string): string {
  let q = asked.replace(/\s+/g, " ").trim();
  for (let was = ""; was !== q; ) {
    was = q;
    q = unwrapped(q);
    for (const front of FRONT) q = q.replace(front, "");
    q = q.replace(/^how to (?=\S)/i, "How do I ");
    // Thanks come at the very end, so only the end is searched for them.
    const cut = Math.max(0, q.length - 200), end = BACK.exec(q.slice(cut)), at = cut + (end?.index ?? 0);
    if (end && at > 0 && /\s/.test(q.slice(0, at))) q = q.slice(0, at) + (/\?/.test(end[0]) ? "?" : "");
  }
  // Nothing but manners: there is no question to find under them.
  return inEnglish(q || asked.trim());
}
