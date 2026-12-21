import { createFileRoute } from "@tanstack/react-router";
import { hydrateKeysFromRequest, resolveRuntime } from "@/lib/rag/keys.server";
import { runQueryStream } from "@/lib/rag/query.server";
import { createQuerySseStream } from "@/lib/rag/sse.server";
import { z } from "zod";
import { getChunkForCitation, getDocumentById, getDocumentBySlug } from "@/lib/rag/store.server";
import { streamGenerate } from "@/lib/rag/gemini.server";
import {
  documentRangeFromChunk,
  excerptFromSource,
  excerptHref,
  excerptPrompt,
  sourceCitationSchema,
  sourceExcerptSchema,
} from "@/lib/rag/source-excerpt";
import { answerExcerpt } from "@/lib/rag/extractive";
import { graphEditsSchema } from "@/lib/rag/graphify/edits";

export const Route = createFileRoute("/api/query")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        hydrateKeysFromRequest(request);
        const parsed = z.object({
          question: z.string().trim().min(1).max(4000),
          sourceExcerpt: sourceExcerptSchema.optional(),
          sourceCitation: sourceCitationSchema.optional(),
          retrievalMode: z.enum(["hybrid", "keyword", "dense"]).optional(),
          topK: z.number().int().min(1).max(20).optional(),
          skipCache: z.boolean().optional(),
          corpus: z.string().max(600).nullable().optional(),
          graphEdits: graphEditsSchema.optional(),
          // Earlier turns of this conversation (session-intent.ts). Bounded: a
          // conversation's last eight turns, each with at most five packed passages.
          history: z.array(z.object({
            query: z.string().trim().min(1).max(4000),
            refused: z.boolean().optional(),
            packed: z.array(z.object({ chunkId: z.string().max(200), text: z.string().max(20000), heading: z.string().max(400).nullable().optional() })).max(5).optional(),
            feedback: z.record(z.string().max(200), z.union([z.literal(1), z.literal(-1)])).optional(),
          })).max(8).optional(),
        }).safeParse(await request.json().catch(() => null));
        if (!parsed.success) return Response.json({ error: "Invalid query or graph edits" }, { status: 400 });
        const body = parsed.data;
        const json = (data: object, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
        // Two ways to point at a passage: a selection measured on the source
        // page (slug, version and document offsets), and a citation made
        // inside a retrieved chunk, which only knows offsets in the chunk's
        // own text. Both resolve to one document range before answering, and
        // both refuse with 409 when that range no longer holds.
        let sourceDoc: Awaited<ReturnType<typeof getDocumentById>> = null;
        let sourceExcerpt: ReturnType<typeof excerptFromSource> = null;
        let sourceHref: string | null = null;
        if (body.sourceExcerpt) {
          sourceDoc = await getDocumentBySlug(body.sourceExcerpt.slug);
          sourceExcerpt = sourceDoc ? excerptFromSource(sourceDoc, body.sourceExcerpt) : null;
        } else if (body.sourceCitation) {
          const chunk = await getChunkForCitation(body.sourceCitation.chunkId);
          const doc = chunk ? await getDocumentById(chunk.document_id) : null;
          const range = chunk && doc ? documentRangeFromChunk(chunk, doc, body.sourceCitation) : null;
          if (doc && range) {
            sourceDoc = doc;
            sourceExcerpt = excerptFromSource(doc, {
              slug: doc.slug,
              documentId: doc.id,
              version: doc.version,
              start: range.start,
              end: range.end,
            });
            if (sourceExcerpt) sourceHref = excerptHref(doc.slug, range.start, range.end, doc.version);
          }
        }
        if (body.sourceExcerpt || body.sourceCitation) {
          const doc = sourceDoc;
          const excerpt = sourceExcerpt;
          if (!doc || !excerpt) return json({ error: "This excerpt no longer matches the source. Refresh and select it again." }, 409);
          const citation = {
            title: doc.title,
            version: doc.version,
            ...excerpt,
            ...(sourceHref ? { slug: doc.slug, href: sourceHref } : {}),
          };
          if (!resolveRuntime().generate) {
            // No model: answer from the excerpt itself when its words speak to
            // the question, refuse when they do not, and fall back to the quote
            // for a selection that has no prose to answer from.
            const extractive = answerExcerpt(body.question, excerpt.text);
            if (extractive.kind === "answer") return json({ kind: "answer", answer: extractive.answer, citation });
            if (extractive.kind === "unsupported") return json({ kind: "unsupported", citation });
            return json({ kind: "excerpt", citation });
          }
          try {
            const answer = await streamGenerate({
              ...excerptPrompt(body.question, excerpt.text),
              signal: request.signal,
              onToken: () => {},
            });
            if (/^not in this excerpt[.!]?$/i.test(answer.trim())) return json({ kind: "unsupported", citation });
            return json({ kind: "answer", answer, citation });
          } catch {
            return json({ error: "The explanation could not load. The selected source is still available." }, 502);
          }
        }
        const stream = createQuerySseStream(
          (send, signal) =>
            runQueryStream(
              {
                question: body.question ?? "",
                retrievalMode: body.retrievalMode,
                topK: body.topK,
                skipCache: body.skipCache,
                corpus: body.corpus,
                graphEdits: body.graphEdits,
                history: body.history,
              },
              send,
              signal,
            ),
          request.signal,
        );
        return new Response(stream, {
          headers: {
            "Content-Type": "text/event-stream",
            "Cache-Control": "no-cache, no-store",
            Connection: "keep-alive",
            "X-Accel-Buffering": "no",
          },
        });
      },
    },
  },
});
