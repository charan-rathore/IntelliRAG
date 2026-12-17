import { createFileRoute } from "@tanstack/react-router";
import { Landing } from "@/components/landing/landing";
import landingCss from "../landing.css?url";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "IntelliRAG: answers you can check, line by line" },
      {
        name: "description",
        content:
          "Point IntelliRAG at a repo or a document. Every sentence links to the passage that proves it, and when the source doesn't say, it refuses instead of guessing. Open source, with an MCP server for Claude Code, Codex and Hermes.",
      },
    ],
    links: [
      { rel: "preload", href: "/fonts/FamiljenGrotesk-Variable.woff", as: "font", type: "font/woff", crossOrigin: "anonymous" },
      { rel: "stylesheet", href: landingCss },
    ],
  }),
  component: Landing,
});
