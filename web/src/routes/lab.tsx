import { createFileRoute } from "@tanstack/react-router";
import { Console } from "@/components/console";
import { getLabSnapshot } from "@/lib/rag/functions";

export const Route = createFileRoute("/lab")({
  head: () => ({ meta: [{ title: "The lab · IntelliRAG" }] }),
  loader: () => getLabSnapshot(),
  component: Lab,
});

function Lab() {
  const snapshot = Route.useLoaderData();
  return <Console initial={snapshot} />;
}
