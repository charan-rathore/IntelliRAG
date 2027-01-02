import { repoFrom } from "./landing-repo";

/** What search engines and link previews read, the same way for every page. */
export const SITE = "https://tryintellirag.vercel.app";

/** Chat apps and feeds keep a picture by its address, for weeks. Count this up when the pictures change. */
const DRAWN = 2;
/** Pages with a picture of their own, taken by scripts/previews.py. The rest show the home page. */
export const PREVIEWS = new Set(["ask", "first-contribution", "issues"]);

/** `shared`: what one link to the page is about. Previews show it, and search engines still get the page itself. */
export function page({ path, title, description, data, shared }: { path: string; title: string; description: string; data?: object[]; shared?: Shared | null }) {
  const url = `${SITE}${path === "/" ? "" : path}`, image = `${SITE}/og/${PREVIEWS.has(path.slice(1)) ? path.slice(1) : "home"}.jpg?v=${DRAWN}`;
  return {
    meta: [
      { title: shared?.title ?? title }, { name: "description", content: description },
      { property: "og:type", content: path === "/first-contribution" ? "article" : "website" }, { property: "og:site_name", content: "IntelliRAG" }, { property: "og:url", content: shared ? `${SITE}${shared.path}` : url },
      { property: "og:title", content: shared?.title ?? title }, { property: "og:description", content: shared?.description ?? description }, { property: "og:image", content: image }, { property: "og:image:width", content: "1200" }, { property: "og:image:height", content: "630" }, { property: "og:image:alt", content: title },
      { name: "twitter:card", content: "summary_large_image" }, { name: "twitter:title", content: shared?.title ?? title }, { name: "twitter:description", content: shared?.description ?? description }, { name: "twitter:image", content: image },
    ],
    links: [{ rel: "canonical", href: url || SITE }],
    ...(data ? { scripts: data.map((d) => ({ type: "application/ld+json", children: JSON.stringify({ "@context": "https://schema.org", ...d }).replace(/</g, "\\u003c") })) } : {}),
  };
}

export type Shared = { path: string; title: string; description: string };
/** The router reads `?q=2027` as a number. */
const said = (v: unknown) => (typeof v === "string" || typeof v === "number" || typeof v === "boolean" ? String(v) : "").replace(/\s+/g, " ").trim();
const short = (t: string, most: number) => { const all = [...t]; return all.length > most ? `${all.slice(0, most - 1).join("").trimEnd()}…` : t; };

/** /ask?repo=…&q=… A link someone sends should say what it answers. */
export function sharedAsk(search: Record<string, unknown>): Shared | null {
  const repo = repoFrom(said(search.repo).slice(0, 200)), q = said(search.q).slice(0, 500);
  if (!repo) return null;
  return {
    path: `/ask?${new URLSearchParams({ repo, ...(q ? { q } : {}) })}`,
    title: q ? `${short(q, 90)} (${repo})` : `Ask ${repo} anything`,
    description: q ? `The line in ${repo}'s own docs that answers this, or a plain "the docs don't say".` : `Ask in plain words. It reads ${repo}'s docs and quotes the line that answers.`,
  };
}

/** /issues?repo=… */
export function sharedIssues(search: Record<string, unknown>): Shared | null {
  const repo = repoFrom(said(search.repo).slice(0, 200));
  return repo ? { path: `/issues?${new URLSearchParams({ repo })}`, title: `Issues you can fix in ${repo}`, description: `Open issues in ${repo} that nobody is fixing yet, with the files to open first and the steps to a pull request.` } : null;
}

/** What people call it. "python" or "sdk" says nothing without whose it is. */
export const nameOf = (repo: string) => { const name = repo.split("/")[1]!; return /^(?:python|javascript|typescript|java|go|rust|ruby|php|sdk|cli|docs?|core|client|server|api|web|website|app|site|main|examples?|tools?|charts?|community)$/i.test(name) ? repo : name; };
/** /owner/name, which is a GitHub address with the host changed. */
export function sharedLand(repo: string, issue?: number): Shared {
  const name = nameOf(repo);
  return issue
    ? { path: `/${repo}/issues/${issue}`, title: `Is ${name} #${issue} free to fix?`, description: `Whether someone already has issue #${issue} in ${repo}, and what usually happens to a stranger's pull request there.` }
    : { path: `/${repo}`, title: `If you send ${name} a fix, will it land?`, description: `What happened to the pull requests strangers sent ${repo} in the last four months: merged, still waiting or closed.` };
}
