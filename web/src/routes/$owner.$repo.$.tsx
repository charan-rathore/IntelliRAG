import { createFileRoute, notFound } from "@tanstack/react-router";
import { Land } from "@/components/land";
import { repoFrom } from "@/lib/landing-repo";
import { page, sharedLand } from "@/lib/seo";

const issueIn = (rest = "") => { const n = /^issues\/(\d{1,9})(?:\/|$)/.exec(rest)?.[1]; return n ? Number(n) : undefined; };
/** Any page below a project on GitHub. An issue gets its own answer; the rest get the project's. */
export const Route = createFileRoute("/$owner/$repo/$")({
  beforeLoad: ({ params }) => { if (!repoFrom(`${params.owner}/${params.repo}`)) throw notFound(); },
  head: ({ params }) => { const shared = sharedLand(`${params.owner}/${params.repo}`, issueIn(params._splat)); return page({ path: "/issues", title: shared.title, description: shared.description, shared }); },
  component: function UnderRepo() { const { owner, repo, _splat } = Route.useParams(); return <Land repo={repoFrom(`${owner}/${repo}`)!} issue={issueIn(_splat)} />; },
});
