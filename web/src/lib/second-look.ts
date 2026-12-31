/**
 * What a maintainer would stop at, found before they see it.
 *
 * The first half is certain and needs no model: a line an assistant forgot to replace, a conflict marker, a key.
 * The second half needs judgement. Code picks the lines worth asking about and a decision model says how likely
 * each one is a problem, so every remark has a place in the diff. We measured the usual signs of "AI slop" on
 * 2,069 pull requests and they flag good work as often as bad (eval/slop), so nothing here says who or what
 * wrote a change, and nothing adds up to a score.
 */
import { decide, hasSecret, type Jev, type Question } from "./jev";
import { familyOf, isAside, isTest, type PullFile } from "./pr-review";

export type Remark = { kind: "leftover" | "conflict" | "secret" | "comment" | "hides" | "unrelated" | "rule"; path: string; line: number; text: string; say: string; /** Only for the ones a model judged. */ likely?: number };
export type ProjectRule = { text: string; path: string; line: number };
type Added = { path: string; line: number; text: string; hunk: number };
type Hunk = { path: string; line: number; body: string; added: number };

/** Added lines with their numbers in the new file, and the pieces they came in. */
export function addedIn(files: PullFile[]): { lines: Added[]; hunks: Hunk[] } {
  const lines: Added[] = [], hunks: Hunk[] = [];
  for (const f of files) {
    if (!f.patch) continue;
    let n = 0, on = false;
    for (const row of f.patch.split("\n")) {
      const at = /^@@ -\d+(?:,\d+)? \+(\d+)/.exec(row);
      if (at) { n = Number(at[1]); on = true; hunks.push({ path: f.filename, line: n, body: "", added: 0 }); continue; }
      if (!on || row.startsWith("\\")) continue;
      const h = hunks.at(-1)!;
      h.body += `${row}\n`;
      if (row[0] === "+") { h.added++; lines.push({ path: f.filename, line: n, text: row.slice(1), hunk: hunks.length - 1 }); }
      if (row[0] !== "-") n++;
    }
  }
  return { lines, hunks };
}

/** Written by an assistant in place of code it didn't repeat, or said to the person who asked. Never meant to be committed. */
const LEFTOVER = /^\s*(?:\/\/|#|\/\*|\*|<!--|--)?\s*(?:(?:\.{3}|…)\s*(?:\(?(?:the )?(?:rest|remainder) of|\(?(?:existing|remaining|previous|other|your) (?:code|implementation|methods?|functions?|logic|imports?)\b)|(?:the )?rest of (?:the|your) (?:code|file|function|implementation|class) (?:remains|stays|is|here|unchanged)|(?:certainly|sure|absolutely)[!,] (?:here|i)\b|here(?:'s| is) (?:the|your) (?:updated|modified|corrected|complete|fixed) (?:code|version|file|implementation)|as an ai (?:language )?model\b)/i;
const MARKER = /^(?:<{7} |>{7} |={7}$|\|{7} )/;

export function certain(files: PullFile[]): Remark[] {
  const out: Remark[] = [], { lines } = addedIn(files), marked = new Set(lines.filter((l) => /^(?:<{7} |>{7} )/.test(l.text)).map((l) => l.path));
  for (const l of lines) {
    const here = { path: l.path, line: l.line, text: l.text.trim().slice(0, 160) };
    if (hasSecret(l.text) && !isTest(l.path)) out.push({ ...here, kind: "secret", text: "", say: "This looks like a real key. Take it out and cancel it: once it's pushed, somebody has it." });
    // Seven equals signs are also a heading in Markdown and reST.
    else if (MARKER.test(l.text) && marked.has(l.path)) out.push({ ...here, kind: "conflict", say: "A merge conflict was committed here." });
    else if (LEFTOVER.test(l.text) && familyOf(l.path)) out.push({ ...here, kind: "leftover", say: "An assistant left this in place of the real code, or was talking to you." });
  }
  return out;
}

const COMMENT = /^\s*(?:\/\/|#(?!!|\[|include|define|if|endif|pragma)|\*|\/\*)(.*)$/;
/** Told to a tool, not to a reader. */
const DIRECTIVE = /^(?:eslint|prettier|ts-|@ts|noqa|type:|pylint|mypy|pragma|nolint|go:|\+build|clippy|SPDX|copyright|TODO|FIXME|region|endregion|v8 ignore|istanbul|noinspection|@)/i;
const CATCHES = /^\s*(?:\}?\s*catch\b.*\{?|except\b.*:)\s*(?:#.*|\/\/.*)?$/;
const MOST = { comment: 14, hides: 8, unrelated: 10, rule: 8 };
const YES = 0.7;

type Put = Omit<Remark, "likely"> & { q: Question };
/** The questions, each about one place. Exported so the benchmark asks exactly what the product asks. */
export function toAsk(files: PullFile[], said: string, rules: ProjectRule[] = []): Put[] {
  const code = files.filter((f) => familyOf(f.filename) && !isAside(f.filename)), { lines, hunks } = addedIn(code), out: Put[] = [];
  const near = (i: number, n: number) => lines.slice(i, i + n).filter((l) => l.path === lines[i]!.path && l.hunk === lines[i]!.hunk).map((l) => l.text).join("\n");
  const put = (kind: Remark["kind"], at: { path: string; line: number }, text: string, say: string, q: Question) => { if (out.filter((o) => o.kind === kind).length < MOST[kind as keyof typeof MOST]) out.push({ kind, path: at.path, line: at.line, text: text.trim().slice(0, 160), say, q }); };

  lines.forEach((l, i) => {
    const words = COMMENT.exec(l.text)?.[1]?.slice(0, 2_000).trim().replace(/\*\/$/, "").trimEnd();
    // One line above code is where a comment that repeats it lives. A block explaining something is left alone.
    const before = lines[i - 1], next = lines[i + 1], alone = (o?: Added) => !o || o.path !== l.path || Math.abs(o.line - l.line) > 1 || !COMMENT.test(o.text);
    if (words && !DIRECTIVE.test(words) && words.split(/\s+/).length > 1 && words.length < 90 && alone(before) && alone(next) && next?.line === l.line + 1 && next.path === l.path && next.text.trim())
      put("comment", l, l.text, "The comment says what the next line already says. Say why, or drop it.", {
        type: "noul", instructions: { question: "Does the comment only repeat what the code under it says, without giving a reason, a limit or anything a reader couldn't see from the code?", comment: words, code: near(i + 1, 4) },
        criteria: { true: "Deleting the comment would lose nothing.", false: "It says why, names a case, warns about something, or labels a section." },
      });
    if (CATCHES.test(l.text) && !isTest(l.path))
      put("hides", l, l.text, "This may hide a failure somebody needs to see. Catch the one error you expect, or let it fail.", {
        type: "noul", instructions: { question: "Does this handler swallow an error, so that something going wrong would look like nothing happened?", code: near(i, 8) },
        criteria: { true: "It catches broadly and does nothing, only logs, or returns an empty or default value without a reason.", false: "It catches an expected error, raises it again, reports it to the caller, or says why it's safe to ignore." },
      });
  });
  const told = said.replace(/<!--[\s\S]*?-->/g, "").trim();
  if (told.length > 40 && hunks.length > 1) for (const h of hunks) if (h.added && !isTest(h.path))
    put("unrelated", h, h.body.split("\n").find((r) => r[0] === "+")?.slice(1) ?? "", "Your description doesn't seem to cover this part. Say why it's here, or leave it for another pull request.", {
      type: "noul", instructions: { question: "Is this piece of the change unrelated to what the author says the pull request is for?", what_the_author_says: told.slice(0, 2500), file: h.path, piece: h.body.slice(0, 2500) },
      criteria: { true: "It changes something else, such as formatting, renames or another feature.", false: "It's part of the described change, or needed for it: imports, callers, types, clean-up of what it touches." },
    });
  const whole = hunks.map((h) => `${h.path}:${h.line}\n${h.body}`).join("\n").slice(0, 24_000);
  if (whole) for (const r of rules)
    put("rule", r, r.text, "This project's own rule, and the change may not follow it.", {
      type: "noul", instructions: { question: "Does the change break this rule of the project?", rule: r.text, change: whole },
      criteria: { true: "The change itself shows it: a line in it does what the rule forbids or leaves out what it asks for.", false: "It follows the rule, the rule is about something else, or the change can't show either way." },
    });
  return out;
}

/** What the model thinks a maintainer would stop at, likeliest first. */
export async function secondLook(jev: Jev, files: PullFile[], said: string, rules: ProjectRule[] = []): Promise<{ asked: number; remarks: Remark[] }> {
  const all = toAsk(files, said, rules);
  if (!all.length) return { asked: 0, remarks: [] };
  const got = await decide(jev, "Each question carries the piece of a pull request it is about.", Object.fromEntries(all.map((a, i) => [`q${i}`, a.q])));
  const remarks = all.flatMap(({ q: _, ...r }, i) => { const a = got[`q${i}`]; return a?.type === "noul" && a.noul >= YES ? [{ ...r, likely: a.noul }] : []; });
  return { asked: Object.keys(got).length, remarks: remarks.sort((a, b) => b.likely - a.likely) };
}

/** Rules about how code should look, as the project wrote them. Not "be kind", and not how to install it. */
const RULE = /\b(?:must|should|shall|always|never|avoid|prefer|do not|don't|please (?:use|avoid|keep|don't)|required?|instead of)\b/i;
const ABOUT_CODE = /\b(?:comments?|docstrings?|types?|typed|imports?|exceptions?|errors?|names?|naming|variables?|functions?|class(?:es)?|tests?|assert\w*|lines?|indent\w*|quotes?|style|format\w*|logging|print|dependenc(?:y|ies)|public API|backwards?|deprecat\w*|refactor\w*|unrelated|one (?:change|thing|fix))\b/i;
export function codeRules(guides: Array<{ path: string; text: string }>): ProjectRule[] {
  const out: ProjectRule[] = [];
  for (const g of guides) {
    let fenced = false;
    g.text.split("\n").forEach((raw, i) => {
      if (/^\s*(?:```|~~~)/.test(raw)) { fenced = !fenced; return; }
      const text = raw.replace(/^\s*(?:[-*+>]|\d+[.)])\s+/, "").replace(/[*`_]/g, "").trim();
      if (!fenced && text.length > 25 && text.length < 260 && !/^#|^\||https?:\/\/\S+$/.test(text) && RULE.test(text) && ABOUT_CODE.test(text)) out.push({ text, path: g.path, line: i + 1 });
    });
  }
  return out.slice(0, MOST.rule);
}
