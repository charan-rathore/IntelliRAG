import { contentTokens } from "./text";

type Page = { path: string; text: string };
type Counted = { times: Map<string, number>; length: number; title: Set<string> };
/** Counting a page's words is most of the work, so a page is counted once, however many questions follow. */
const counted = new WeakMap<Page, Counted>();
const HEADING = /^(?:#{1,6} .+|.+\r?\n([=\-~^`#*"+])\1{3,})$/gm;

/** What a page is called: its file name, or its folder's when the file is only "index". */
function nameOf(path: string): string {
  const parts = path.split("/"), file = parts.at(-1)!.replace(/\.\w+$/, "");
  return (/^(?:index|readme)$/i.test(file) ? parts.at(-2) ?? "" : file).replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[._-]+/g, " ");
}
function count(page: Page): Counted {
  const had = counted.get(page); if (had) return had;
  const words = contentTokens(page.text), times = new Map<string, number>();
  for (const w of words) times.set(w, (times.get(w) ?? 0) + 1);
  const c = { times, length: words.length, title: new Set(contentTokens(`${nameOf(page.path)} ${(page.text.match(HEADING) ?? []).join(" ")}`)) };
  counted.set(page, c); return c;
}

/**
 * The pages a question is about, best first. Whole pages are ranked before any
 * line is: a line that shares three words with the question can come from any
 * page, while the page it belongs on shares them all the way through (BM25 over
 * whole pages, which "Embeddings vs. Grep", arXiv 2611.20455, found to be most
 * of what embeddings add). A word in the page's name or a heading counts again.
 * The project's own name is on every page, so it says nothing about which.
 */
export function pagesAbout<P extends Page>(question: string, pages: P[], repo = ""): P[] {
  const own = new Set(contentTokens(repo.replace(/[/_.-]+/g, " "))), all = [...new Set(contentTokens(question))], some = all.filter((w) => !own.has(w)), words = some.length ? some : all;
  if (!words.length || !pages.length) return [];
  const each = pages.map(count), average = each.reduce((n, c) => n + c.length, 0) / each.length || 1;
  const worth = new Map(words.map((w) => { const n = each.filter((c) => c.times.has(w)).length; return [w, Math.log(1 + (each.length - n + 0.5) / (n + 0.5))]; }));
  const score = (c: Counted) => words.reduce((sum, w) => { const n = c.times.get(w) ?? 0, rare = worth.get(w)!; return sum + rare * n * 3 / (n + 2 * (0.5 + 0.5 * c.length / average)) + (c.title.has(w) ? rare : 0); }, 0);
  return each.map((c, i) => ({ page: pages[i]!, score: score(c) })).filter((x) => x.score > 0).sort((a, b) => b.score - a.score).map((x) => x.page);
}
/** Is the word on any page at all? */
export const onAnyPage = (word: string, pages: Page[]): boolean => { const w = contentTokens(word); return !w.length || pages.some((p) => { const c = count(p); return w.every((t) => c.times.has(t)); }); };
