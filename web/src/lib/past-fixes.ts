/**
 * Which test goes with a file, read from what people changed together before.
 * A name is a weak guess: `skipping.py` has its tests in `test_skipping.py`, but
 * `core.py` has them in `test_options.py`. The last ten changes to the file know.
 * Measured on 5,085 changes in twelve projects (eval/which-test). No AI is involved.
 */
import { isTest } from "./pr-review";

export type Changed = { filename: string; status?: string; previous_filename?: string };
export type PastChange = { sha: string; title: string; url: string; files: Changed[]; parents?: number };
/** `times` is 0 when only the name says so. */
export type GoesWith = { path: string; times: number };
export type Past = {
  path: string;
  /** How many changes were read, and how many of them touched a test. */
  read: number; tested: number;
  /** The likeliest first, three at most. */
  tests: GoesWith[];
  /** The smallest recent change that touched the first of them: something to copy the shape of. */
  example: { title: string; url: string; files: number } | null;
  /** Changes that also added a line for the release notes, and where the last one put it. */
  notes: { times: number; path: string } | null;
};
type Ask = <T>(path: string) => Promise<T>;

/** Ten changes and the list of them: eleven of the sixty requests a visitor has in an hour. */
export const LOOKS = 10;
/** A change this wide is a rename or a new formatter, and says nothing about what goes together. */
const WIDE = 25;
const CODE = /\.(?:pyx?|[cm]?[jt]sx?|vue|svelte|go|rs|rb|php|java|kt|swift|cs|c|cc|cpp|h|hpp|ex|exs|scala)$/i;
const NOTES = /(?:^|\/)(?:change(?:log|s)|news|whatsnew|history|release[-_]?notes?|changelog_unreleased|newsfragments|\.changeset)(?:[^/]*$|\/)/i;
const PLAYED = /(?:^|\/)playground\//i;
const tests = (p: string) => CODE.test(p) && (isTest(p) || PLAYED.test(p));
/** `test_options.py`, `options.test.ts` and `_options.py` are all about options. */
const about = (p: string) => p.split("/").pop()!.replace(/\.\w+$/, "").toLowerCase().replace(/^tests?[_-]|[._-](?:tests?|spec)$/g, "").replace(/^_+/, "").replace(/-/g, "_");

/** The newest change comes first. `named` is the test its name points at, when the file list is at hand: one more vote, never the last word. Pure, so the eval runs this very function. */
export function goesWith(path: string, past: PastChange[], known: (test: string) => boolean = () => true, named: string | null = null): GoesWith[] {
  const score = new Map<string, number>(), times = new Map<string, number>(), now = new Map<string, string>(), gone = new Set<string>();
  past.forEach((c, age) => {
    // Going back in time, an old name leads to the one the file has today.
    const at = (p: string): string => { let q = p; for (let i = 0; i < 5 && now.has(q); i++) q = now.get(q)!; return q; };
    const narrow = c.files.length <= WIDE, code = c.files.filter((f) => CODE.test(f.filename) && !tests(f.filename)).length || 1;
    for (const f of c.files) {
      const p = at(f.filename);
      if (f.status === "removed" && !score.has(p)) gone.add(p);
      if (narrow && f.status !== "removed" && tests(p) && !gone.has(p) && known(p)) { score.set(p, (score.get(p) ?? 0) + 0.97 ** age / Math.sqrt(code)); times.set(p, (times.get(p) ?? 0) + 1); }
      if (f.status === "renamed" && f.previous_filename) now.set(f.previous_filename, p);
    }
  });
  if (named && !gone.has(named)) score.set(named, score.get(named) ?? 0);
  for (const p of score.keys()) if (p === named || about(p) === about(path)) score.set(p, score.get(p)! + 1);
  return [...score].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 3).map(([p]) => ({ path: p, times: times.get(p) ?? 0 }));
}

export function readPast(path: string, past: PastChange[], named: string | null = null): Past {
  const whole = past.filter((c) => c.files.some((f) => f.filename !== path || f.status !== "added")), list = goesWith(path, whole, undefined, named);
  const noted = whole.filter((c) => c.files.length <= WIDE).flatMap((c) => { const n = c.files.find((f) => NOTES.test(f.filename) && f.status !== "removed"); return n ? [n.filename] : []; });
  const first = list[0]?.path, shape = whole.filter((c) => c.files.some((f) => f.filename === first) && c.files.some((f) => f.filename === path)).sort((a, b) => a.files.length - b.files.length)[0];
  return {
    path, read: whole.length, tested: whole.filter((c) => c.files.some((f) => tests(f.filename) && f.status !== "removed")).length, tests: list,
    example: shape ? { title: shape.title, url: shape.url, files: shape.files.length } : null,
    notes: noted.length ? { times: noted.length, path: noted[0]! } : null,
  };
}

/** Commits never change, so `keep` may hold each one for good. */
export async function pastFixes(repo: string, path: string, ask: Ask, keep: <T>(key: string, get: () => Promise<T>) => Promise<T> = (_k, get) => get(), named: string | null = null): Promise<Past> {
  type Row = { sha: string; html_url: string; parents?: unknown[]; commit: { message: string } };
  const list = await ask<Row[]>(`/repos/${repo}/commits?${new URLSearchParams({ path, per_page: String(LOOKS) })}`);
  const all = await Promise.all(list.filter((c) => (c.parents?.length ?? 1) < 2).map((c) => keep(`${repo}@${c.sha}`, async (): Promise<PastChange> => {
    const one = await ask<{ files?: Changed[] }>(`/repos/${repo}/commits/${c.sha}`);
    return { sha: c.sha, title: c.commit.message.split("\n")[0]!.slice(0, 160), url: c.html_url, files: (one.files ?? []).map(({ filename, status, previous_filename }) => ({ filename, ...(status && { status }), ...(previous_filename && { previous_filename }) })) };
  })));
  return readPast(path, all, named);
}

const some = (n: number, of: number) => (n === of ? (of === 1 ? "The last change" : `All of the last ${of} changes`) : `${n} of the last ${of} changes`);
/** The same words on the page and for an agent. Every one of them is a count, not a promise. */
export function saysPast(p: Past): { head: string; notes: string | null } {
  if (!p.read) return { head: "GitHub shows no earlier changes to this file, so there's no pattern to go by.", notes: null };
  if (!p.tested) return { head: `${p.read === 1 ? "The last change" : `None of the last ${p.read} changes`} to this file ${p.read === 1 ? "didn't touch" : "touched"} a test. Ask in the thread how they'd like it tested.`, notes: notesOf(p) };
  return { head: `${some(p.tested, p.read)} to this file came with a test.`, notes: notesOf(p) };
}
const notesOf = (p: Past) => (p.notes && p.notes.times * 3 >= p.read ? `${some(p.notes.times, p.read)} also added a line for the release notes, last in` : null);

/** The plan with its guessed test swapped for the one history found. Where it named none, its advice still stands. */
export function withTest<P extends { namedTest: string | null; guide: Array<{ detail: string }> }>(pick: P, test: string): P {
  const was = pick.namedTest; if (!was || was === test) return pick;
  return { ...pick, namedTest: test, guide: pick.guide.map((g) => ({ ...g, detail: g.detail.replaceAll(`\`${was}\``, `\`${test}\``) })) };
}
