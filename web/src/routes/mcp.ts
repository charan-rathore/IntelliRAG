import { createFileRoute } from "@tanstack/react-router";
import { handleMcp } from "@/lib/mcp.server";

/** The MCP server, by its link. Opened in a browser it shows how to add it. */
export const Route = createFileRoute("/mcp")({
  server: { handlers: { POST: ({ request }) => handleMcp(request), OPTIONS: ({ request }) => handleMcp(request), DELETE: ({ request }) => handleMcp(request),
    GET: ({ request }) => (request.headers.get("accept")?.includes("text/html") ? new Response(null, { status: 302, headers: { Location: "/connect" } }) : handleMcp(request)) } },
});
