/**
 * Other people's text, made safe to look through.
 *
 * A README or an issue can be sixty thousand spaces, or one line of nothing but brackets, by accident or on purpose.
 * Some patterns try such a run from every place it could begin, which takes seconds for one page and holds up everybody
 * else. Nobody reads a line like that, so its middle is dropped. Every line keeps its number and ordinary text isn't touched.
 */
const LINE = 3_000, RUN = 200;
export function calm(text: string): string {
  let t = text.replace(/\r\n?/g, "\n").replace(/[\u2028\u2029]/g, " ");
  t = t.replace(/([^\S\n]|[^\w\s])\1{200,}/g, (run) => run.slice(0, RUN));
  t = t.replace(/\w{400,}/g, (word) => word.slice(0, 400));
  return t.length <= LINE ? t : t.split("\n").map((l) => (l.length > LINE ? l.slice(0, LINE) : l)).join("\n");
}

/** The same for an issue, a pull request or a comment, where nobody counts lines: a long gap is a gap. */
export function calmPost(text: string | null | undefined): string {
  if (!text) return "";
  let gap = 0, notes = 0, fences = 0;
  // Each opening mark is looked for its end through all the rest, so ten thousand of them are too.
  const few = calm(text).replace(/<!--|```/g, (mark) => ((mark === "```" ? ++fences > 400 : ++notes > 100) ? "" : mark));
  return few.split("\n").filter((l) => (gap = l.trim() ? 0 : gap + 1) < 4).join("\n");
}
