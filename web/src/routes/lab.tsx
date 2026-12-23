import { createFileRoute } from "@tanstack/react-router";
import { Console } from "@/components/console";
import { page } from "@/lib/seo";
import { getLabSnapshot } from "@/lib/rag/functions";

export const Route = createFileRoute("/lab")({
  head: () => page({ path: "/lab", title: "The lab: see how an answer was found | IntelliRAG", description: "Watch retrieval work: every passage considered, its score, the gate that decides what may be quoted, and the knowledge graph behind it." }),
  loader: () => getLabSnapshot(),
  component: Lab,
});

function Lab() {
  const snapshot = Route.useLoaderData();
  return <Console initial={snapshot} />;
}
