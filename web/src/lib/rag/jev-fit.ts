/**
 * A second opinion on which issue suits somebody, from a decision model and the person's own key.
 *
 * The rules in issue-scout.ts already leave out what's taken. This is for what rules can't read: whether the report says
 * enough to start, how big the fix looks, and if it's near what this person does. Each is a guess and is shown as one.
 * It never makes a taken issue look free, and without a key nothing here runs.
 */
import { decide, type Jev, type Question } from "../jev";

export type Fit = { clear: number | null; suits: number | null; size: "small" | "medium" | "large" | null };
export type Asked = { number: number; title: string; body: string | null; labels: string[] };
export type Person = { likes: string; languages: string[]; merged: string[] };

const known = (p: Person) => Boolean(p.likes.trim() || p.languages.length || p.merged.length);
export async function fitOf(jev: Jev, issue: Asked, person: Person): Promise<Fit> {
  const questions: Record<string, Question> = {
    clear: { type: "noul", instructions: "Could a newcomer start on this today with what the issue says, without asking anybody a question first?", criteria: { true: "It says what's wrong or wanted, how to see it, and what should happen instead.", false: "Something they'd need is missing, still being argued about, or left for the maintainers to decide." } },
    size: { type: "choice", instructions: "How much of the project would the smallest good fix touch?", criteria: { small: "One place, a few lines and a test.", medium: "A few files that belong together.", large: "Many files, a new design, or a change other people depend on." } },
    ...(known(person) ? { suits: { type: "noul" as const, instructions: "Is this issue close to what `person` has done or says they'd like to do?", criteria: { true: "The same kind of problem, tool or part of a project.", false: "Nothing about them points to it." } } } : {}),
  };
  const got = await decide(jev, { issue: { title: issue.title, labels: issue.labels.slice(0, 8), body: (issue.body ?? "").slice(0, 6000) }, ...(known(person) ? { person: { would_like: person.likes.slice(0, 80), languages: person.languages.slice(0, 5), merged_pull_requests: person.merged.slice(0, 12) } } : {}) }, questions);
  const p = (k: string) => { const a = got[k]; return a?.type === "noul" ? a.noul : null; }, size = got.size;
  return { clear: p("clear"), suits: p("suits"), size: size?.type === "choice" ? (size.choice as Fit["size"]) : null };
}

/** Between the ones that are free. What it couldn't say counts as a shrug, not a no. */
export const worthOfFit = (f: Fit) => (f.suits ?? 0.5) + (f.clear ?? 0.5) + ({ small: 0.3, medium: 0.15, large: 0 }[f.size ?? "medium"] ?? 0);
const pct = (n: number) => `${Math.round(n * 100)}%`;
export function fitSays(f: Fit): string[] {
  return [
    f.suits === null ? "" : `${pct(f.suits)} likely to be close to what you do.`,
    f.clear === null ? "" : `${pct(f.clear)} likely to say enough to start today.`,
    f.size ? { small: "Looks like one place and a few lines.", medium: "Looks like a few files.", large: "Looks big. Fine to learn on, slow to get merged." }[f.size] : "",
  ].filter(Boolean);
}
