import { createFileRoute } from "@tanstack/react-router";
import { handleWebRequest } from "@/lib/web-search/route.server";

/** GET /api/web?repo=owner/name&q=question: what the web says when the project's docs don't. */
export const Route = createFileRoute("/api/web")({
  server: { handlers: { GET: ({ request }) => handleWebRequest(request) } },
});
