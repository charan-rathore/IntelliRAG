import { SITE } from "./seo";

/**
 * What a browser may do on our pages.
 *
 * We print other people's READMEs, issues and code. Everything is escaped, and this is the second lock: if a piece of
 * it ever got through as markup, the browser still wouldn't run it, or let it send anything to a place not listed.
 */
export const newNonce = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));

/** The only places a page may ask, and what for. A new one has to be added here on purpose. */
export const ASKED = [
  "https://api.github.com", // issues and pull requests, on the visitor's own allowance
  "https://raw.githubusercontent.com", // a project's docs and code
  "https://data.jsdelivr.com", // the list of a project's files, when GitHub's allowance is used up
  "https://cdn.jsdelivr.net", // the same files, from there
  "https://registry.npmjs.org", // where a package an error stops in keeps its code
  "https://pypi.org", // the same, for Python
];

export function headersFor(o: { page: boolean; nonce: string; /** The page's own scripts, by what is in them. Then the number isn't needed. */ scripts?: string[]; dev?: boolean; preview?: boolean; https?: boolean }): Record<string, string> {
  const always = {
    "X-Content-Type-Options": "nosniff",
    // The address of a page here says which project and whose pull requests somebody looked up. Other sites don't get to know.
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
    "Cross-Origin-Opener-Policy": "same-origin",
  };
  if (!o.page) return { ...always, "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'" };
  // Vercel puts its comment bar on previews, and Vite needs its own socket while developing.
  const live = o.preview ? " https://vercel.live" : "", here = o.dev ? " ws: 'unsafe-eval'" : "";
  return {
    ...always,
    "X-Frame-Options": "DENY",
    "Content-Security-Policy": [
      "default-src 'self'",
      `script-src 'self' ${o.scripts ? o.scripts.map((h) => `'sha256-${h}'`).join(" ") : `'nonce-${o.nonce}'`}${live}${o.dev ? " 'unsafe-eval'" : ""}`,
      // React sets styles on elements, which can't carry a number. A style can't run anything.
      `style-src 'self' 'unsafe-inline'${live}`,
      "img-src 'self' data: blob: https:",
      `font-src 'self' data:${live}`,
      `connect-src 'self' ${ASKED.join(" ")}${live}${o.preview ? " wss://ws-us3.pusher.com" : ""}${here ? " ws:" : ""}`,
      "worker-src 'self' blob:",
      "media-src 'self' blob:",
      o.preview ? "frame-src https://vercel.live" : "frame-src 'none'",
      "frame-ancestors 'none'", "object-src 'none'", "base-uri 'none'", "form-action 'self' https://github.com",
      ...(o.https && !o.dev ? ["upgrade-insecure-requests"] : []),
    ].join("; "),
  };
}

/**
 * The same page for everybody, so it can be kept close to them and still be there when this server isn't. A number made
 * for one visit can't be shared, so the page's own scripts are allowed by their exact contents instead. Only scripts
 * that carry the number count: one that got in with somebody's README has none, and still doesn't run.
 */
export async function sealed(html: string, nonce: string): Promise<{ html: string; scripts: string[] }> {
  const ours = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)].filter((m) => m[1]!.includes(`nonce="${nonce}"`) && !/\ssrc=/.test(m[1]!)).map((m) => m[2]!);
  const scripts = await Promise.all([...new Set(ours)].map(async (s) => btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))))));
  return { html: html.replaceAll(nonce, ""), scripts };
}
/** Pages that show what's stored on this server now. The rest only change when we ship. */
export const changes = (path: string) => /^\/(?:lab|sources)(?:\/|$)/.test(path);
/** Five minutes fresh. For a day after that it's shown at once while a new one is made, and for a week when we can't make one. */
export const KEEP_PAGE = "max-age=300, stale-while-revalidate=86400, stale-if-error=604800";

/** What the visit counter is told. /pallets/flask becomes /a-project, and a question or a username never leaves. */
const OURS = new Set(["", "ask", "issues", "review", "check", "trail", "git", "practice", "lab", "walkthrough", "first-contribution", "sources", "safety", "connect"]);
export function plainAddress(url: string): string {
  const at = new URL(url), first = at.pathname.split("/")[1] ?? "";
  return `${at.origin}${OURS.has(first) ? (first ? `/${first}` : "/") : "/a-project"}`;
}

/** The site's old addresses. Links people already shared keep working, and end up at the one name we use. */
const BEFORE = new Set(["intellirag-live-own-track.vercel.app", "branchling.vercel.app"]);
export function movedTo(request: Request): string | null {
  const at = new URL(request.url);
  // Tools that call the API stay where they are: not all of them follow a move.
  if (!BEFORE.has(at.host) || !/^(?:GET|HEAD)$/.test(request.method) || /^\/(?:api|_|mcp)/.test(at.pathname)) return null;
  return `${SITE}${at.pathname}${at.search}`;
}
