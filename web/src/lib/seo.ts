/** What search engines and link previews read, the same way for every page. */
export const SITE = "https://intellirag-live-own-track.vercel.app";

export function page({ path, title, description, data }: { path: string; title: string; description: string; data?: object[] }) {
  const url = `${SITE}${path === "/" ? "" : path}`, image = `${SITE}/og.jpg`;
  return {
    meta: [
      { title }, { name: "description", content: description },
      { property: "og:type", content: path === "/first-contribution" ? "article" : "website" }, { property: "og:site_name", content: "IntelliRAG" }, { property: "og:url", content: url },
      { property: "og:title", content: title }, { property: "og:description", content: description }, { property: "og:image", content: image },
      { name: "twitter:card", content: "summary_large_image" }, { name: "twitter:title", content: title }, { name: "twitter:description", content: description }, { name: "twitter:image", content: image },
    ],
    links: [{ rel: "canonical", href: url || SITE }],
    ...(data ? { scripts: data.map((d) => ({ type: "application/ld+json", children: JSON.stringify({ "@context": "https://schema.org", ...d }).replace(/</g, "\\u003c") })) } : {}),
  };
}
