import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import { Analytics } from "@vercel/analytics/react";
import { plainAddress } from "@/lib/security-headers";
import appCss from "../styles.css?url";

const APP_NAME = "IntelliRAG";

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: APP_NAME },
      {
        name: "description",
        content:
          "Ask a pinned source and inspect the evidence. IntelliRAG offers source-backed extracts in the public demo and generated cited answers only when configured.",
      },
      { name: "theme-color", content: "#000000" },
    ],
    links: [
      { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
      { rel: "stylesheet", href: appCss },
      { rel: "manifest", href: "/site.webmanifest" },
      { rel: "apple-touch-icon", href: "/brand/icon-180.png" },
    ],
  }),
  component: () => (
    <html lang="en" className="antialiased" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body className="min-h-dvh bg-bg font-sans text-fg">
        <Outlet />
        <Scripts />
        {/* Which page was opened, never what was asked: the part after "?" and people's project names stay here. */}
        <Analytics beforeSend={(e) => ({ ...e, url: plainAddress(e.url) })} />
      </body>
    </html>
  ),
});
