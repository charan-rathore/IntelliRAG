import { createFileRoute } from "@tanstack/react-router";
import { handleIssuesRequest, handleLeadsRequest } from "@/lib/rag/issue-scout.server";

/**
 * GET /api/issues?repo=owner/name&user=login&limit=5
 * Open issues in a public repository, ranked for one contributor, each with
 * the files to read and a reproduce → failing test → fix plan.
 */
export const Route = createFileRoute("/api/issues")({
  server: {
    handlers: {
      GET: ({ request }) => handleIssuesRequest(request),
      POST: ({ request }) => handleLeadsRequest(request),
    },
  },
});
