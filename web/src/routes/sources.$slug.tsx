import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { SourceExcerptReader } from "@/components/rag/source-excerpt-reader";
import { getSourceDocument } from "@/lib/rag/functions";

export const Route = createFileRoute("/sources/$slug")({
  loader: ({ params }) => getSourceDocument({ data: { slug: params.slug } }),
  // A citation links here with the passage it points at, so the page opens on
  // the marked text instead of the top of the document.
  validateSearch: (search: Record<string, unknown>) => {
    const int = (v: unknown) =>
      typeof v === "number" ? v : typeof v === "string" && /^\d+$/.test(v) ? Number(v) : undefined;
    const start = int(search.start);
    const end = int(search.end);
    const v = int(search.v);
    // All keys stay optional so a link without a range is a plain source link.
    return { ...(start !== undefined ? { start } : {}), ...(end !== undefined ? { end } : {}), ...(v !== undefined ? { v } : {}) };
  },
  component: SourcePage,
});

function SourcePage() {
  const doc = Route.useLoaderData();
  const { start, end, v } = Route.useSearch();
  const highlight = start !== undefined && end !== undefined ? { start, end, version: v } : null;
  if (!doc) {
    return (
      <main className="mx-auto max-w-2xl px-6 py-16">
        <p className="text-muted">Document not found.</p>
        <Link to="/lab" className="mt-4 inline-block text-sm text-primary underline">
          Back to console
        </Link>
      </main>
    );
  }
  return (
    <main className="mx-auto max-w-2xl px-6 py-10">
      <Link to="/lab" className="inline-flex items-center gap-2 text-sm text-muted hover:text-fg">
        <ArrowLeft className="size-4" />
        Console
      </Link>
      <p className="mt-6 text-sm font-medium text-muted">
        {doc.sourceType}, v{doc.version}
      </p>
      <h1 className="mt-2 font-display text-3xl tracking-[-0.03em] text-fg">{doc.title}</h1>
      {doc.sourceUri && (
        <p className="mt-2 break-all text-xs text-subtle">{doc.sourceUri}</p>
      )}
      <SourceExcerptReader key={`${doc.id}:${doc.version}`} doc={doc} highlight={highlight} />
    </main>
  );
}
