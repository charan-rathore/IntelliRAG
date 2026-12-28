import { createFileRoute } from "@tanstack/react-router";
import { Landing } from "@/components/landing/landing";
import { page, SITE } from "@/lib/seo";
import landingCss from "../landing.css?url";
import squaresCss from "../squares.css?url";

const ABOUT = "Point IntelliRAG at any GitHub repo. Get answers pinned to the line that proves them, open source issues that are really free to fix, and the files to start in. Free and open source, with an MCP server for Claude Code and Codex.";
const HEAD = page({
  path: "/", title: "IntelliRAG: ask any GitHub repo, find your first open source issue", description: ABOUT,
  data: [{ "@type": "SoftwareApplication", name: "IntelliRAG", applicationCategory: "DeveloperApplication", operatingSystem: "Any", url: SITE, description: ABOUT, license: "https://opensource.org/license/mit", offers: { "@type": "Offer", price: "0", priceCurrency: "USD" }, sameAs: ["https://github.com/charan-rathore/IntelliRAG"] }],
});

export const Route = createFileRoute("/")({
  head: () => ({
    ...HEAD,
    links: [
      ...HEAD.links,
      { rel: "preload", href: "/fonts/HankenGrotesk-Variable.woff2", as: "font", type: "font/woff2", crossOrigin: "anonymous" },
      { rel: "stylesheet", href: landingCss },
      { rel: "stylesheet", href: squaresCss },
    ],
  }),
  component: Landing,
});
