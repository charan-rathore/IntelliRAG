import { createFileRoute } from "@tanstack/react-router";
import { handleCheckRequest } from "@/lib/proofread.server";

/** POST /api/check {repo, answer}: which claims in the answer the repository agrees with. */
export const Route = createFileRoute("/api/check")({ server: { handlers: { POST: ({ request }) => handleCheckRequest(request) } } });
