/**
 * "Say it before they ask." Three questions about your own change, and a check
 * that the answers point at it. Nothing here writes an answer or judges if one
 * is right: a maintainer does that. It only notices when an answer could have
 * been written without reading the change.
 */
import { decide, type Jev, type Question } from "./jev";
import type { PullFile } from "./pr-review";
import type { Review } from "./pr-review-run";

export type Said = { broke: string; why: string; know: string; again: string };
export type Ask = { id: keyof Said; ask: string; hint: string };
export const NOTHING: Said = { broke: "", why: "", know: "", again: "" };

const base = (path: string) => path.split("/").at(-1)!;
const list = (names: string[]) => names.map((n) => `\`${n}\``).join(names.length > 2 ? ", " : " or ");
/** What an answer can name to show it's about this change: its functions first, then its files. */
export function namesIn(r: Pick<Review, "asked" | "touched">): string[] {
  const code = r.touched.filter((p) => !/\.(?:md|mdx|rst|txt|lock|snap)$|(?:^|\/)(?:tests?|__tests__|docs?)\/|[._]test\.|\.spec\./i.test(p));
  return [...new Set([...r.asked.map((a) => a.name), ...(code.length ? code : r.touched).map(base)])];
}

/** The questions, each with something from this pull request in it. */
export function asks(r: Pick<Review, "asked" | "touched" | "lines" | "earlier">): Ask[] {
  const names = namesIn(r).slice(0, 3), tried = (r.earlier ?? []).filter((e) => e.state !== "merged");
  return [
    { id: "broke", ask: "What went wrong, and who runs into it?", hint: "One case somebody could try. What they did, and what they got." },
    { id: "why", ask: "Why did it happen?", hint: names.length ? `Say what the old code did. Name it, like ${list(names)}.` : "Say what the old version did." },
    { id: "know", ask: "How do you know it's fixed?", hint: r.lines.tests ? `You changed ${r.lines.tests} lines of tests. What did they say before the fix, and after?` : "There's no test in it. What did you run, and what did it print?" },
    ...(tried.length ? [{ id: "again" as const, ask: `What's different from ${tried.slice(0, 2).map((e) => `#${e.number}`).join(" and ")}?`, hint: "Somebody tried this before and it wasn't merged. Read why first." }] : []),
  ];
}

const words = (t: string) => t.trim().split(/\s+/).filter(Boolean).length;
const RAN = /`[^`]+`|\b(?:npm|pnpm|yarn|npx|bun|pytest|python3?|go test|cargo|make|tox|gradle|mvn|dotnet|ruby|rspec|vitest|jest|node)\b|\b(?:pass(?:es|ed)?|fail(?:s|ed)?|printed|prints|returns?|exit(?:s|ed)?|error)\b/i;
/** What a maintainer would still have to ask, or null when the answer points at the change. */
export function stillAsks(id: keyof Said, text: string, r: Pick<Review, "asked" | "touched">): string | null {
  if (words(text) < 6) return "Too short to help. A sentence or two is enough.";
  if (id === "why") {
    const names = namesIn(r), said = text.toLowerCase();
    // "issue-scout.ts" is named by "issue-scout" too.
    if (names.length && !names.some((n) => said.includes(n.toLowerCase()) || said.includes(n.replace(/\.\w+$/, "").toLowerCase()))) return `It could be about any change. Name the code it's about, like ${list(names.slice(0, 2))}.`;
  }
  if (id === "know" && !RAN.test(text)) return "Say what you ran and what it said.";
  return null;
}

/** The description, made only of what they wrote. */
export function describe(said: Said, r: Pick<Review, "issues" | "earlier">): string {
  const tried = (r.earlier ?? []).filter((e) => e.state !== "merged").slice(0, 2).map((e) => `#${e.number}`).join(" and ");
  return [
    r.issues.length ? r.issues.map((n) => `Fixes #${n}`).join(", ") : "",
    said.broke.trim(),
    said.why.trim() && `**Why it happened**\n\n${said.why.trim()}`,
    said.know.trim() && `**How I checked it**\n\n${said.know.trim()}`,
    tried && said.again.trim() && `**Different from ${tried}**\n\n${said.again.trim()}`,
  ].filter(Boolean).join("\n\n");
}

const DEEPER: Record<keyof Said, { fits: string; hollow: string; say: string }> = {
  broke: { fits: "It gives a concrete case: what somebody did and what they got.", hollow: "It only says something was broken, wrong or could be better.", say: "It doesn't say what somebody would see. Give one case they could try." },
  why: { fits: "It explains how the old code led to the problem.", hollow: "It says what was changed, not why the old code went wrong.", say: "That says what you changed. What did the old code do that caused it?" },
  know: { fits: "It says what was run or tried and what happened.", hollow: "It claims it works without saying what was run or seen.", say: "Say what you ran and what it said, before and after." },
  again: { fits: "It names a difference from the earlier attempt.", hollow: "It doesn't mention the earlier attempt or what's different.", say: "Say what the earlier attempt did, and what you do instead." },
};
/**
 * The same check, and with a decision model behind it, a deeper one: does the answer fit this diff, or would it fit
 * any? The model never sees an answer the simple check already sent back, and it can only ask again.
 */
export async function understood(all: Ask[], said: Partial<Said>, r: Pick<Review, "asked" | "touched">, files: PullFile[], jev: Jev | null): Promise<Array<Ask & { still: string | null }>> {
  const first = all.map((q) => ({ ...q, still: said[q.id]?.trim() ? stillAsks(q.id, said[q.id]!, r) : q.hint })), left = first.filter((q) => q.still === null);
  if (!jev || !left.length) return first;
  const change = files.map((f) => `${f.filename}\n${f.patch ?? ""}`).join("\n").slice(0, 24_000);
  const got = await decide(jev, { change }, Object.fromEntries(left.map((q): [string, Question] => [q.id, {
    type: "choice", instructions: { question: "Which describes this answer, given by the person who made the change?", asked: q.ask, answer: said[q.id]!.slice(0, 2000) },
    criteria: { fits: DEEPER[q.id].fits, hollow: DEEPER[q.id].hollow, elsewhere: "It describes something the change doesn't do." },
  }]))).catch((): Record<string, undefined> => ({}));
  return first.map((q) => {
    const a = got[q.id];
    // Being sent back wrongly costs a learner more than a maintainer's extra question, so it has to be fairly sure.
    if (q.still !== null || a?.type !== "choice" || a.choice === "fits" || (a.probabilities[a.choice] ?? 0) < 0.75) return q;
    return { ...q, still: a.choice === "hollow" ? DEEPER[q.id].say : "That doesn't seem to match the change. Read the diff again, then say it in your words." };
  });
}
