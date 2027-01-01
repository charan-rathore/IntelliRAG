import { contentTokens } from "../rag/text";
import type { WebHit } from "./types";

/**
 * Many projects keep their docs on a website, not in the repo. When the repo's files don't answer, this picks the
 * right page there, reads it, and quotes the line, under the same rule as everywhere else: the line, or no.
 */

export type Page = { url: string; title: string; text: string; /** What the search picked out of it. */ passages: string[] };
export type SiteAnswer = { heading: string | null; quote: string | null; title: string; url: string; /** It shares half the question's words or fewer. Of 14 such lines in eval/their-docs, one was the answer, so they aren't quoted. */ close: boolean; /** Opens the page at the quoted words. */ link: string; /** Set when the page is about one version. */ version: string | null; code: string | null };

/** Places a project links to that aren't its docs. */
const NOT_DOCS = /(?:^|\.)(?:github\.com|gitlab\.com|npmjs\.com|pypi\.org|crates\.io|packagist\.org|rubygems\.org|discord\.(?:gg|com)|twitter\.com|x\.com|t\.me|youtube\.com|linkedin\.com|medium\.com|arxiv\.org|huggingface\.co)$/i;
/** The site a project names as its own, or null. */
export function siteOf(homepage: string | null | undefined): string | null {
  if (!homepage?.trim()) return null;
  try {
    const u = new URL(/^https?:/i.test(homepage ?? "") ? homepage! : `https://${homepage}`), host = u.hostname.toLowerCase().replace(/^www\./, "");
    return !/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(host) || /^[\d.]+$/.test(host) || NOT_DOCS.test(host) ? null : host;
  } catch { return null; }
}

// "it" and "id" are also ordinary words in an address, so a language counts only as the first folder or the first part of the host.
const LANGUAGE = /^(?:ar|bn|cs|da|de|el|es|fa|fi|fr|he|hi|hu|id|it|ja|jp|ko|kr|nl|no|pl|pt|ro|ru|sv|th|tr|uk|vi|zh|cn)(?:[-_][a-z]{2,4})?$/i;
const TALK = /^(?:blog|forum|forums|community|discuss|discourse|answers|lists|mailman|status|jobs|store|shop)\./i, TALK_PATH = /^\/(?:blog|forum|community|message-id|list|news|press|careers|pricing|partners|customers|t)(?:\/|$)|\/(?:history|changelogs?|release-?notes|releases|whats-?new)(?:[/._-]|$)/i;
// "2.5-archived", "v4.x", "1.x-lts" and "release-3.2" are versions too.
const VERSION = /^(?:release-)?v?\d{1,3}(?:x|(?:[.-](?:\d+|x))*|(?:\.(?:\d+|x))+[-_][a-z]+)$/i, CURRENT = /^(?:latest|stable|current)$/i, UNRELEASED = /^(?:main|master|next|head|dev|devel|nightly|canary|edge|unstable)$/i;

/** The address without what trackers added, and the page a person would open rather than its copy for machines. */
export function tidy(url: string): string {
  const u = new URL(url); u.search = ""; u.hash = ""; u.username = ""; u.password = "";
  u.pathname = decodeURI(u.pathname).replace(/^\/llm\/markdown\//, "/").replace(/^\/raw\/(?=.*\.mdx?$)/, "/").replace(/\/_sources\/(.+?)(?:\.(?:rst|md))?\.txt$/, "/$1.html")
    .replace(/\/index\.(?:html\.md|md|json|html)$/, "/").replace(/\.(?:md|mdx)$/, "").replace(/(.)\/$/, "$1");
  return u.href;
}
const partsOf = (url: string) => { const u = new URL(url); return [u.hostname.split(".")[0]!, ...u.pathname.split("/")]; };
export function versionOf(url: string): string | null {
  const at = partsOf(url).find((p) => VERSION.test(p) && /\d/.test(p));
  return at ? at.replace(/^release-/i, "").replace(/[-_][a-z]+$/i, "").replace(/^v(\d+)-(\d+)$/i, "v$1.$2") : null;
}
/** "next" ends an address as a page's own name in /docs/iterators/next, and as a version in /docs/next. */
const isName = (at: number, last: number) => at === last && at > 1;
/** The released docs first, then the ones being written, then numbers from high to low. */
const newness = (url: string) => {
  const v = versionOf(url); if (v === null) return partsOf(url).some((p, n, all) => UNRELEASED.test(p) && !isName(n - 2, all.length - 2)) ? 1e9 : Infinity;
  return v.replace(/^v/i, "").split(/[.-]/).slice(0, 2).reduce((n, p, i) => n + (Number.parseInt(p, 10) || 0) / 1000 ** i, 0);
};
/** The same for every version of one page. */
const pageOf = (url: string) => {
  const u = new URL(url), label = (p: string, named = false) => (VERSION.test(p) && /\d/.test(p)) || (!named && (CURRENT.test(p) || UNRELEASED.test(p))) || /^en(?:[-_]us)?$/i.test(p);
  const host = u.hostname.replace(/^www\./, "").split(".");
  return `${(label(host[0]!) ? host.slice(1) : host).join(".")}/${u.pathname.replace(/\.html?$/, "").split("/").filter(Boolean).filter((p, n, all) => !label(p, isName(n, all.length - 1))).join("/")}`.toLowerCase();
};
/** Where projects keep their docs: "book" is what mdBook, Rust's usual choice, calls them. The rest of a site is often what users uploaded: plugins, templates, packages. */
const DOCS = /^(?:docs?|documentation|developers?|manual|reference|learn|guides?|book|help|support|wiki)$/i;
const OUTDATED = /deprecated|legacy|obsolete/i;

/** The search's score alone doesn't tell a page that answers from one that doesn't. Below this, none did. See eval/their-docs. */
export const ON_TOPIC = 0.5;

type Found = { url: string; title: string; score: number };
/** The pages worth reading: this project's docs, in English, each in its newest version. `copies` are the addresses of all of them. */
export function pagesToRead(hits: Found[], site: string, most = 2, least = ON_TOPIC): Array<Found & { copies: string[] }> {
  const pages = new Map<string, Found & { copies: string[] }>();
  for (const h of [...hits].sort((a, b) => b.score - a.score)) {
    let url: string; try { url = tidy(h.url); } catch { continue; }
    const u = new URL(url), host = u.hostname.toLowerCase().replace(/^www\./, "");
    if (h.score < least || (host !== site && !host.endsWith(`.${site}`)) || TALK.test(host) || TALK_PATH.test(u.pathname)) continue;
    const folder = u.pathname.split("/")[1] ?? "", sub = host === site ? "" : host.split(".")[0]!;
    if (LANGUAGE.test(folder) || LANGUAGE.test(sub)) continue;
    const key = pageOf(url), had = pages.get(key);
    if (!had) { pages.set(key, { url, title: h.title, score: h.score, copies: [url] }); continue; }
    if (!had.copies.includes(url)) had.copies.push(url);
    // An old version answers confidently and wrongly, so it's read only when there's no newer copy.
    if (newness(url) > newness(had.url)) Object.assign(had, { url, title: h.title });
  }
  const found = [...pages.values()], docs = found.some((p) => partsOf(p.url).some((x) => DOCS.test(x)));
  const newest = Math.max(0, ...found.map((p) => newness(p.url)).filter((n) => n < 1e9));
  const worth = (p: Found) => p.score - (OUTDATED.test(`${p.url} ${p.title}`) ? 0.2 : 0) - (docs && !partsOf(p.url).some((x) => DOCS.test(x)) ? 0.15 : 0) - 0.15 * Math.max(0, 1 - newness(p.url) / Math.max(1, newest));
  return found.sort((a, b) => worth(b) - worth(a)).slice(0, most);
}

/**
 * Links to offer when no line can be quoted. The search is often right about the page and unsure about it: in
 * eval/their-docs, pages that answer scored from 0.31. A link claims nothing, so the bar is lower than for a quote.
 */
export const pagesToOffer = (hits: Found[], site: string) => pagesToRead(hits, site, 3, 0.3).map(({ url, title }) => ({ url, title }));

/** Markdown as it reads on the page. Names in code and escaped signs keep every character: `EXPO_PUBLIC_[NAME]`. */
const spoken = (s: string) => {
  const kept: string[] = [], keep = (t: string) => `\ue000${kept.push(t) - 1}\ue001`;
  return s.replace(/(`+)(.+?)\1/g, (_, _t, code: string) => keep(code)).replace(/\\([\W_])/g, (_, c: string) => keep(c))
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/(?<!\w)[*_]{1,3}(?=\S)|(?<=\S)[*_]{1,3}(?!\w)/g, "")
    .replace(/\ue000(\d+)\ue001/g, (_, n: string) => kept[Number(n)]!).replace(/\s+/g, " ").trim();
};
/** Browsers open the page at these words and light them up. If the words moved, it's just the page. */
export function linkTo(url: string, quote: string): string {
  const words = quote.split(" ").filter(Boolean), part = (w: string[]) => encodeURIComponent(w.join(" ")).replace(/-/g, "%2D");
  if (words.length < 3) return url;
  return `${url}#:~:text=${words.length <= 10 ? part(words) : `${part(words.slice(0, 5))},${part(words.slice(-5))}`}`;
}

type Block = { code: boolean; heading: string; text: string; bones: string };
const bare = (t: string) => t.replace(/&(?:gt|lt|amp|quot);/g, " ").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
/** The page as headings, paragraphs and code, in order. */
export function blocksOf(markdown: string): Block[] {
  const out: Block[] = []; let heading = "", para: string[] = [], code: string[] | null = null;
  const add = (text: string, isCode: boolean) => { const t = isCode ? text.replace(/^\n+|\s+$/g, "") : spoken(text); if (bare(t).length > 5) out.push({ code: isCode, heading, text: t, bones: bare(t) }); };
  const flush = () => { if (para.length) add(para.join(" "), false); para = []; };
  for (const line of markdown.split("\n")) {
    if (/^\s*(?:```|~~~)/.test(line)) { if (code) { add(code.join("\n"), true); code = null; } else { flush(); code = []; } continue; }
    if (code) { code.push(line); continue; }
    const h = /^#{1,6}\s+(.+)/.exec(line);
    if (h) { flush(); heading = spoken(h[1]!.slice(0, 300).replace(/(?<=[^\s#].*?)\s*\[[^\]]*\]\([^)]*#[^)]*\)\s*$/, "")).replace(/[\u200b#]+$/, "").replace(/\s*(?:Copy link to clipboard|Anchor|Permalink)$/i, "").trim(); continue; }
    if (!line.trim() || /^\s*(?:!\[|\||---)/.test(line)) { flush(); continue; }
    if (/^\s*(?:[-*+]|\d+\.)\s/.test(line)) flush();
    para.push(line.replace(/^\s*(?:[-*+]|\d+\.)\s+/, "").replace(/^\s*>\s?/, ""));
  }
  if (code) add(code.join("\n"), true);
  flush(); return out;
}

/** Long examples are cut to the part the question is about. A comment often names it: "# Restart a deployment". */
function trimmed(code: string, asked: Set<string>): string {
  // Some pages come back with an empty line after every line of code. A short example may have its own, so it's left alone.
  const all = code.split("\n"), spaced = all.length > 10 && all.every((l, n) => n % 2 === 0 || !l.trim()), lines = spaced ? all.filter((_, n) => n % 2 === 0) : all; if (lines.length <= 14) return lines.join("\n");
  const about = lines.map((l) => (/^\s*(?:#|\/\/|--)/.test(l) ? contentTokens(l).filter((t) => asked.has(t)).length : 0)), best = about.indexOf(Math.max(...about));
  if (!about[best]) return lines.slice(0, 14).join("\n");
  let end = best + 1; while (end < lines.length && end - best < 10 && (lines[end]!.trim() || end === best + 1) && !(end > best + 1 && /^\s*(?:#|\/\/|--)/.test(lines[end]!))) end++;
  return lines.slice(best, end).join("\n");
}

/** Says what the page is about, or points somewhere else, without answering anything. */
const ASIDE = /^\(|\bthis (?:page|guide|section|document|chapter|tutorial) (?:covers|describes|explains|shows|is about|will)\b/i;

/**
 * The search knows which passage is about the question, by meaning. The page decides what is said: only text found on
 * it, word for word, is shown.
 */
export function answerFrom(pages: Page[], question: string, project = ""): SiteAnswer | null {
  // The project's name is on every page, so sharing it means nothing.
  const name = new Set(contentTokens(project)), all = [...new Set(contentTokens(question))], own = all.filter((t) => !name.has(t)), asked = own.length ? own : all, wanted = new Set(asked); let best: { score: number; page: Page; blocks: Block[]; at: number } | null = null;
  pages.forEach((page, rank) => {
    // Judged by what would be shown. A long example has every word somewhere.
    const blocks = blocksOf(page.text), words = blocks.map((b) => new Set(contentTokens(`${b.heading} ${b.code ? trimmed(b.text, wanted) : short(b.text)}`))), share = (has: (t: string) => boolean) => asked.filter(has).length / Math.max(1, asked.length);
    const picked = new Map<number, number>(), sections = new Map<string, number>();
    page.passages.forEach((passage, nth) => {
      const said = bare(passage);
      blocks.forEach((b, at) => {
        const there = said.includes(b.bones.slice(0, 48)) || (b.bones.length > 160 && [60, 120, 180, 240].some((n) => n + 48 < b.bones.length && said.includes(b.bones.slice(n, n + 48))));
        if (there && !picked.has(at)) { picked.set(at, nth); if (!sections.has(b.heading)) sections.set(b.heading, nth); }
      });
    });
    blocks.forEach((b, at) => {
      // The passage names the section. The line that answers can be a paragraph further down in it.
      const nth = picked.get(at) ?? sections.get(b.heading); if (nth === undefined) return;
      const next = blocks[at + 1], example = !b.code && next?.code && next.heading === b.heading, heading = new Set(contentTokens(b.heading));
      const hit = share((t) => words[at]!.has(t) || (!!example && words[at + 1]!.has(t))) + share((t) => heading.has(t)) * 0.15;
      const score = hit + (b.code || example ? 0.2 : 0) - (picked.has(at) ? 0 : 0.1) - Math.min(nth, 3) * 0.05 - rank * 0.2 - (b.text.length < 40 && !b.code ? 0.1 : 0) - (ASIDE.test(b.text) ? 0.3 : 0);
      if (!best || score > best.score) best = { score, page, blocks, at };
    });
  });
  const found = best as { score: number; page: Page; blocks: Block[]; at: number } | null; if (!found) return null;
  const { page, blocks, at } = found, b = blocks[at]!, same = (o: Block | undefined) => (o && o.heading === b.heading ? o : undefined);
  // A file name above an example isn't a sentence.
  const said = (o: Block | undefined) => (o && !o.code && /\S\s+\S+\s+\S/.test(o.text) ? o : undefined);
  const prose = b.code || !said(b) ? [at - 1, at - 2, at + 1].map((n) => said(same(blocks[n]))).find(Boolean) : b;
  // "This will turn it off" is about the example above it.
  const above = !b.code && /^(?:this|that)\b/i.test(b.text) ? same(blocks[at - 1]) : undefined, code = b.code ? b : above?.code ? above : [blocks[at + 1], blocks[at + 2]].map(same).find((o) => o?.code);
  const quote = prose ? short(prose.text) : "";
  const example = code ? trimmed(code.text, wanted) : null, count = (text: string) => { const has = new Set(contentTokens(text)); return asked.filter((t) => has.has(t)).length; };
  // The page's title can add a word, "Elasticsearch", but the line has to bring its own.
  const alone = count(`${b.heading} ${quote} ${example ?? ""}`), shared = count(`${page.title} ${b.heading} ${quote} ${example ?? ""}`);
  return { close: shared * 2 <= asked.length || alone * 2 < asked.length, heading: b.heading || null, quote: quote || null, code: example, title: page.title, url: page.url, link: linkTo(page.url, quote || b.heading), version: versionOf(page.url) };
}
/** One or two sentences. The rest is a click away, highlighted. */
const short = (t: string) => { if (t.length <= 320) return t; const cut = t.slice(0, 320), end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? ")); return end > 80 ? cut.slice(0, end + 1) : `${cut.slice(0, cut.lastIndexOf(" "))}…`; };
/** What the page keeps when there is no line to quote. */
export type SiteReply = { answer: SiteAnswer | null; hits: WebHit[] };
