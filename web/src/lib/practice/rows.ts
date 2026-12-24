import { BUGS, type Bug } from "./bugs";

/** One bug's code: the lines shown, each kept (" "), removed ("-") or added ("+") by the fix. */
export type Code = { date: string; sha: string; rows: Array<[" " | "-" | "+", string]>; test: string };
export type Line = { n: number | null; sign: " " | "-" | "+"; text: string };

/** Numbered as the file was before the fix; an added line has no number there. */
export function numbered(bug: Bug, code: Code): Line[] {
  let n = bug.from - 1;
  return code.rows.map(([sign, text]) => ({ sign, text, n: sign === "+" ? null : ++n }));
}

const COMMENT = /^\s*(#|\/\/|\/\*|\*)/;
/** Lines that say something about the code instead of doing something: blank, a comment, or inside a docstring. */
export function talk(lines: Line[]): boolean[] {
  let open = false;
  return lines.map(({ text }) => {
    const marks = text.split('"""').length - 1, inside = open;
    if (marks % 2) open = !open;
    return inside || marks > 0 || !text.trim() || COMMENT.test(text);
  });
}

/** What someone has done with one bug. Kept in their browser and nowhere else. */
export type Mark = { how: "found" | "shown"; hints: number; tries: number };
export type Marks = Record<string, Mark>;

export function readMarks(saved: string | null): Marks {
  try {
    const all = JSON.parse(saved ?? "{}") as Record<string, Partial<Mark> | null>, out: Marks = {};
    for (const { id } of BUGS) {
      const m = all?.[id];
      if (m && (m.how === "found" || m.how === "shown")) out[id] = { how: m.how, hints: Number(m.hints) || 0, tries: Number(m.tries) || 0 };
    }
    return out;
  } catch { return {}; }
}

/** The next one to try: the first untouched one after this, then the ones that had to be shown. */
export function nextBug(marks: Marks, at: string): string | null {
  const from = BUGS.findIndex((b) => b.id === at), round = [...BUGS.slice(from + 1), ...BUGS.slice(0, from)];
  return (round.find((b) => !marks[b.id]) ?? round.find((b) => marks[b.id]!.how === "shown"))?.id ?? null;
}
