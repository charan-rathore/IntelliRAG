import { createFileRoute } from "@tanstack/react-router";
import { handleReviewRequest } from "@/lib/pr-review.server";

/** POST /api/review {repo, head, asked, touched}: what the rest of the repo still says about the names a pull request changed. */
export const Route = createFileRoute("/api/review")({ server: { handlers: { POST: ({ request }) => handleReviewRequest(request) } } });
