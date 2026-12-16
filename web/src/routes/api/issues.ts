import { createFileRoute } from "@tanstack/react-router";
import { scoutRepository } from "@/lib/rag/issue-scout.server";
import { GithubApiError } from "@/lib/rag/github";

/**
 * GET /api/issues?repo=owner/name&user=login&limit=5
 * Open issues in a public repository, ranked for one contributor, each with
 * the files to read and a reproduce → failing test → fix plan.
 */
export const Route = createFileRoute("/api/issues")({ server: { handlers: {
  GET: async ({ request }) => {
    const params = new URL(request.url).searchParams;
    const repo = (params.get("repo") ?? "").slice(0, 200);
    if (!repo) return Response.json({ error: "Pass repo, as owner/name or a github.com URL." }, { status: 400 });
    const user = params.get("user")?.slice(0, 40) || null;
    const limit = Number(params.get("limit")) || 5;
    try {
      const result = await scoutRepository({ repo, user, limit, token: process.env.GITHUB_TOKEN?.trim() || undefined });
      return Response.json(result, { headers: { "Cache-Control": "public, max-age=300" } });
    } catch (error) {
      if (error instanceof GithubApiError) {
        const message =
          error.status === 404 ? "That repository doesn't exist or isn't public."
          : error.status === 403 || error.status === 429 ? "GitHub's rate limit was hit. Try again in a few minutes."
          : `GitHub returned HTTP ${error.status}.`;
        return Response.json({ error: message }, { status: error.status === 404 ? 404 : 502 });
      }
      return Response.json({ error: error instanceof Error ? error.message : "Issue Scout failed." }, { status: 400 });
    }
  },
} } });
