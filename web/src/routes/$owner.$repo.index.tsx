import { createFileRoute, notFound } from "@tanstack/react-router";
import { Land } from "@/components/land";
import { repoFrom } from "@/lib/landing-repo";
import { page, sharedLand } from "@/lib/seo";

/** github.com/owner/name with the host changed. */
export const Route = createFileRoute("/$owner/$repo/")({
  beforeLoad: ({ params }) => { if (!repoFrom(`${params.owner}/${params.repo}`)) throw notFound(); },
  head: ({ params }) => { const shared = sharedLand(`${params.owner}/${params.repo}`); return page({ path: "/issues", title: shared.title, description: shared.description, shared }); },
  component: function RepoPage() { const { owner, repo } = Route.useParams(); return <Land repo={repoFrom(`${owner}/${repo}`)!} />; },
});
