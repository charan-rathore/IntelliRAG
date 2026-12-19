/**
 * Durable corpus store.
 * Neon when DATABASE_URL is set; file-backed PGLite locally.
 * On Vercel when DATABASE_URL is missing, every path delegates to memory.server
 * (process-local, ephemeral). Embeddings do not survive cold starts there, and
 * dense retrieval must not be advertised.
 */
import { getSql, isDbUnavailableError, vercelWithoutDatabase, type Sql } from "@/lib/db";
import { SEED_DOCUMENTS } from "./corpus";
import { REPO_DEMO_DOCUMENT } from "./repo-demo.server";
import { chunkDocument, type ChunkOptions } from "./chunking";
import * as memory from "./memory.server";
import { getStorageStatus } from "./storage";
import { sha256Hex, slugify } from "./text";
import type {
  ChunkKind,
  ChunkRow,
  DocumentHealth,
  DocumentRow,
  SourceType,
  StaleReason,
  UpsertInput,
} from "./types";
import { EMBEDDING_MODEL, FRESHNESS_HALF_LIFE_DAYS } from "./types";
import {
  corpusIdForInput,
  corpusLabel,
  parseCorpusScope,
  SEED_CORPUS_ID,
  type CorpusScope,
  type CorpusSummary,
} from "./corpus-scope";
import { seedPredictedQuestions } from "./suggested-questions.server";
import { findChunkOffset, normalizeSourceBody } from "./source-excerpt";

function dbUnavailable(err: unknown) {
  // Typed boot failures carry the exact classification the raw cause would
  // have received below, so wrapping never changes fallback policy.
  if (isDbUnavailableError(err)) return err.fallbackEligible;
  const msg = err instanceof Error ? err.message : String(err);
  return /pglite|ENOENT|_libs|disabled on Vercel/i.test(msg);
}

export async function ensureSeedDocuments(): Promise<void> {
  if (vercelWithoutDatabase()) return memory.ensureSeedDocuments();
  const demo = await upsertDocument(REPO_DEMO_DOCUMENT);
  await seedPredictedQuestions({
    corpusId: demo.corpusId,
    documentSlug: demo.slug,
    body: REPO_DEMO_DOCUMENT.body,
    title: REPO_DEMO_DOCUMENT.title,
  });
  for (const seed of SEED_DOCUMENTS) {
    const result = await upsertDocument({
      title: seed.title,
      body: seed.body,
      sourceType: seed.sourceType,
      sourceUri: `seed://${seed.slug}`,
      slugHint: seed.slug,
      corpusId: SEED_CORPUS_ID,
    });
    await seedPredictedQuestions({
      corpusId: result.corpusId,
      documentSlug: result.slug,
      body: seed.body,
      title: seed.title,
    });
  }
}

function chunkOptsFrom(input?: {
  filepath?: string | null;
  language?: string | null;
  chunkKind?: ChunkKind;
}): ChunkOptions {
  return {
    filepath: input?.filepath ?? null,
    language: input?.language ?? null,
    kind: input?.chunkKind ?? "prose",
  };
}

export async function replaceChunks(
  documentId: string,
  body: string,
  opts?: ChunkOptions,
  corpusId: string = SEED_CORPUS_ID,
  transaction?: Sql,
): Promise<number> {
  if (vercelWithoutDatabase()) return memory.replaceChunks(documentId, body, opts, corpusId);
  const sql = transaction ?? (await getSql());
  if (!transaction)
    return sql.transaction((tx) => replaceChunks(documentId, body, opts, corpusId, tx));
  // Chunk membership and readiness change together under the same parent
  // lock used by embedding writers, including direct/empty replacements.
  await sql`update documents set embedding_model = null, indexed_at = null,
    updated_at = now() where id = ${documentId}`;
  await sql`delete from chunks where document_id = ${documentId}`;
  const drafts = chunkDocument(body, opts);
  // Chunks are cut in document order, so a forward-only search finds each one
  // at or after the previous chunk's start (overlapping neighbours included).
  // The search collapses whitespace because a chunk that spans a paragraph
  // break carries the separator the chunker joined its pieces with, which the
  // document does not have there; comparing raw text leaves every such chunk
  // with no offset at all.
  const normalized = normalizeSourceBody(body);
  let searchFrom = 0;
  for (const draft of drafts) {
    const id = crypto.randomUUID();
    const hash = await sha256Hex(draft.text);
    const at = findChunkOffset(normalized, draft.text, searchFrom);
    const charStart = at ?? null;
    if (at != null) searchFrom = at + 1;
    await sql`
      insert into chunks (
        id, document_id, ordinal, text, token_count, heading, content_hash,
        filepath, language, symbol, chunk_kind, corpus_id, char_start
      ) values (
        ${id}, ${documentId}, ${draft.ordinal}, ${draft.text}, ${draft.tokenCount},
        ${draft.heading}, ${hash},
        ${draft.filepath}, ${draft.language}, ${draft.symbol}, ${draft.chunkKind},
        ${corpusId}, ${charStart}
      )
    `;
  }
  return drafts.length;
}

export async function upsertDocument(input: UpsertInput): Promise<{
  id: string;
  slug: string;
  version: number;
  skipped: boolean;
  chunkCount: number;
  corpusId: string;
}> {
  if (vercelWithoutDatabase()) return memory.upsertDocument(input);
  const sql = await getSql();
  return sql.transaction((tx) => upsertDurable(input, tx));
}

async function upsertDurable(input: UpsertInput, sql: Sql) {
  const hash = await sha256Hex(input.body);
  const slugBase = slugify(input.slugHint || input.title);
  const corpusId = corpusIdForInput(input);
  // Serialize source updates even when concurrent imports suggest different slugs.
  // The two-key lock namespace is disjoint from the slug lock below.
  if (input.sourceUri) {
    await sql`select pg_advisory_xact_lock(hashtext(${corpusId}), hashtext(${input.sourceUri}))`;
  }
  // Serialize allocation of globally unique slugs.
  await sql`select pg_advisory_xact_lock(hashtext(${slugBase}))`;
  const byUri = input.sourceUri
    ? await sql<DocumentRow>`
        select * from documents
        where source_uri = ${input.sourceUri}
          and coalesce(corpus_id, ${SEED_CORPUS_ID}) = ${corpusId}
        limit 1
      `
    : [];
  // Scope URI and slug identities to the corpus so importing a new revision
  // keeps the documents in the earlier snapshot.
  const existing =
    byUri[0] ??
    (input.sourceUri ? undefined : (
      await sql<DocumentRow>`
        select * from documents
        where slug = ${slugBase} and coalesce(corpus_id, ${SEED_CORPUS_ID}) = ${corpusId}
        limit 1
      `
    )[0]);

  if (existing && existing.content_hash === hash && existing.corpus_id === corpusId) {
    const chunkRows = await sql<{ id: string; filepath: string | null; language: string | null; chunk_kind: string }>`
      select id, filepath, language, chunk_kind from chunks where document_id = ${existing.id}
    `;
    const sample = chunkRows[0];
    if (sample) {
      // A kind/language change alters chunking output, so it must fall through
      // to the full update path; an identical body with only new presentation
      // metadata (title, filepath) refreshes in place without re-chunking.
      const wantKind = input.chunkKind ?? "prose";
      const wantLanguage = input.language ?? null;
      const wantFilepath = input.filepath ?? null;
      // Only code chunking consumes the language label, so a prose language
      // change is metadata; a code language change alters chunk boundaries.
      const shapeChanged =
        sample.chunk_kind !== wantKind ||
        (wantKind === "code" && (sample.language ?? null) !== wantLanguage);
      if (!shapeChanged) {
        const metaChanged =
          existing.title !== input.title ||
          (sample.filepath ?? null) !== wantFilepath ||
          (sample.language ?? null) !== wantLanguage;
        if (metaChanged) {
          await sql`update documents set title = ${input.title}, updated_at = now() where id = ${existing.id}`;
          if ((sample.filepath ?? null) !== wantFilepath || (sample.language ?? null) !== wantLanguage) {
            await sql`update chunks set filepath = ${wantFilepath}, language = ${wantLanguage} where document_id = ${existing.id}`;
          }
        }
        return {
          id: existing.id,
          slug: existing.slug,
          version: existing.version,
          skipped: true,
          chunkCount: chunkRows.length,
          corpusId: existing.corpus_id || corpusId,
        };
      }
    }
  }

  if (existing) {
    const version = existing.version + 1;
    await sql`
      update documents
      set title = ${input.title},
          body = ${input.body},
          content_hash = ${hash},
          version = ${version},
          source_type = ${input.sourceType},
          source_uri = ${input.sourceUri ?? existing.source_uri},
          origin_repo = ${input.originRepo ?? existing.origin_repo},
          origin_ref = ${input.originRef ?? existing.origin_ref},
          corpus_id = ${corpusId},
          embedding_model = null,
          indexed_at = null,
          updated_at = now()
      where id = ${existing.id}
    `;
    const chunkCount = await replaceChunks(
      existing.id,
      input.body,
      chunkOptsFrom(input),
      corpusId,
      sql,
    );
    return {
      id: existing.id,
      slug: existing.slug,
      version,
      skipped: false,
      chunkCount,
      corpusId,
    };
  }

  let slug = slugBase;
  const clash = await sql<{ id: string }>`select id from documents where slug = ${slug}`;
  if (clash.length) slug = `${slugBase}-${crypto.randomUUID().slice(0, 6)}`;
  const id = crypto.randomUUID();
  await sql`
    insert into documents (
      id, slug, title, source_type, source_uri, body, content_hash, version,
      origin_repo, origin_ref, corpus_id
    ) values (
      ${id}, ${slug}, ${input.title}, ${input.sourceType}, ${input.sourceUri ?? null},
      ${input.body}, ${hash}, ${1},
      ${input.originRepo ?? null}, ${input.originRef ?? null}, ${corpusId}
    )
  `;
  const chunkCount = await replaceChunks(id, input.body, chunkOptsFrom(input), corpusId, sql);
  return { id, slug, version: 1, skipped: false, chunkCount, corpusId };
}

/** Cheap revision validation: document metadata only, no chunk counts or vector payloads. */
export async function listGraphDocumentVersions(): Promise<Array<{slug:string;version:number;embeddingModel:string|null}>> {
  if (vercelWithoutDatabase()) return memory.listGraphDocumentVersions();
  const sql=await getSql();
  const rows=await sql<{slug:string;version:number;embedding_model:string|null}>`select slug, version, embedding_model from documents order by slug`;
  return rows.map(r=>({slug:r.slug,version:r.version,embeddingModel:r.embedding_model}));
}

export async function listDocuments(): Promise<DocumentHealth[]> {
  if (vercelWithoutDatabase()) return memory.listDocuments();
  try {
    await ensureSeedDocuments();
    const sql = await getSql();
    const rows = await sql<{
      id: string;
      slug: string;
      title: string;
      source_type: SourceType;
      source_uri: string | null;
      version: number;
      embedding_model: string | null;
      indexed_at: string | null;
      updated_at: string;
      origin_repo: string | null;
      origin_ref: string | null;
      corpus_id: string;
      chunk_count: number;
      embedded_count: number;
    }>`
    select
      d.id,
      d.slug,
      d.title,
      d.source_type,
      d.source_uri,
      d.version,
      d.embedding_model,
      d.indexed_at,
      d.updated_at,
      d.origin_repo,
      d.origin_ref,
      d.corpus_id,
      count(c.id)::int as chunk_count,
      count(c.embedding)::int as embedded_count
    from documents d
    left join chunks c on c.document_id = d.id
    group by d.id
    order by d.updated_at desc
  `;
    return rows.map((row) => {
      const storage = getStorageStatus();
      const staleReasons: StaleReason[] = [];
      const embeddedCount = storage.durable ? row.embedded_count : 0;
      if (!storage.durable) staleReasons.push("ephemeral_storage");
      if (!row.indexed_at) staleReasons.push("never_indexed");
      if (storage.durable && row.chunk_count > 0 && row.embedded_count < row.chunk_count) {
        staleReasons.push("missing_embeddings");
      }
      if (row.embedding_model && row.embedding_model !== EMBEDDING_MODEL) {
        staleReasons.push("model_mismatch");
      }
      if (row.indexed_at) {
        const ageDays = (Date.now() - new Date(row.indexed_at).getTime()) / (1000 * 60 * 60 * 24);
        if (ageDays > FRESHNESS_HALF_LIFE_DAYS) staleReasons.push("age");
      }
      return {
        id: row.id,
        slug: row.slug,
        title: row.title,
        sourceType: row.source_type,
        sourceUri: row.source_uri,
        version: row.version,
        chunkCount: row.chunk_count,
        embeddedCount,
        embeddingModel: storage.durable ? row.embedding_model : null,
        indexedAt: storage.durable ? row.indexed_at : null,
        updatedAt: row.updated_at,
        staleReasons,
        originRepo: row.origin_repo,
        originRef: row.origin_ref,
        corpusId: row.corpus_id || SEED_CORPUS_ID,
      };
    });
  } catch (err) {
    if (dbUnavailable(err)) return memory.listDocuments();
    throw err;
  }
}

export async function getDocumentById(id: string): Promise<DocumentRow | null> {
  if (vercelWithoutDatabase()) return memory.getDocumentById(id);
  const sql = await getSql();
  const rows = await sql<DocumentRow>`
    select * from documents where id = ${id} limit 1
  `;
  return rows[0] ?? null;
}

/** The chunk an answer cited, for mapping its range back onto the document. */
export async function getChunkForCitation(chunkId: string): Promise<ChunkRow | null> {
  if (vercelWithoutDatabase()) return memory.getChunkForCitation(chunkId);
  const sql = await getSql();
  const rows = await sql<ChunkRow>`
    select * from chunks where id = ${chunkId} limit 1
  `;
  return rows[0] ?? null;
}

export async function getDocumentBySlug(slug: string): Promise<DocumentRow | null> {
  if (vercelWithoutDatabase()) return memory.getDocumentBySlug(slug);
  const sql = await getSql();
  const rows = await sql<DocumentRow>`
    select * from documents where slug = ${slug} limit 1
  `;
  return rows[0] ?? null;
}

export async function listPendingChunks(
  limit = 8,
  expectedModel = EMBEDDING_MODEL,
): Promise<Array<ChunkRow & { title: string }>> {
  if (vercelWithoutDatabase()) return memory.listPendingChunks(limit, expectedModel);
  const sql = await getSql();
  return sql<ChunkRow & { title: string }>`
    select c.*, d.title
    from chunks c
    join documents d on d.id = c.document_id
    where c.embedding is null
       or coalesce(c.embedding_model, '') <> ${expectedModel}
    order by c.created_at asc
    limit ${limit}
  `;
}

export async function saveChunkEmbeddings(
  updates: Array<{ id: string; embedding: number[]; model: string }>,
): Promise<void> {
  if (!updates.length) return;
  if (!getStorageStatus().denseAvailable) return;
  if (vercelWithoutDatabase()) return memory.saveChunkEmbeddings(updates);
  const sql = await getSql();
  await sql.transaction(async (tx) => {
    // Serialize batches touching the same document, including batches writing
    // different chunks. Otherwise each can inspect an incomplete snapshot and
    // race the document's final readiness marker. Stable order avoids deadlocks.
    await tx`
      select id from documents
      where id in (
        select document_id from chunks where id = any(${updates.map((u) => u.id)}::text[])
      )
      order by id for update
    `;
    const batch = new Map<string, (typeof updates)[number]>();
    for (const update of updates) {
      if (update.embedding.length) batch.set(update.id, update);
    }
    const rows = await tx<{ document_id: string }>`
      update chunks as c
      set embedding = u.embedding::text, embedding_model = u.model
      from jsonb_to_recordset(${JSON.stringify([...batch.values()])}::jsonb)
        as u(id text, embedding jsonb, model text)
      where c.id = u.id
      returning c.document_id
    `;
    const touched = [...new Set(rows.map((row) => row.document_id))];
    await tx`
      update documents as d
      set embedding_model = readiness.model,
          indexed_at = case when readiness.model is not null then now() else null end,
          updated_at = now()
      from (
        select document_id,
          case when count(embedding) = count(*)
                 and count(embedding_model) = count(*)
                 and count(distinct embedding_model) = 1
                 and min(embedding_model) <> ''
            then min(embedding_model) else null end as model
        from chunks where document_id = any(${touched}::text[])
        group by document_id
      ) as readiness
      where d.id = readiness.document_id
    `;
  });
}

export async function listCorpora(): Promise<CorpusSummary[]> {
  const documents = await listDocuments();
  const counts = new Map<string, number>();
  for (const doc of documents) {
    const id = doc.corpusId || SEED_CORPUS_ID;
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => {
      if (a[0] === SEED_CORPUS_ID) return -1;
      if (b[0] === SEED_CORPUS_ID) return 1;
      return a[0].localeCompare(b[0]);
    })
    .map(([id, documentCount]) => ({ id, documentCount, label: corpusLabel(id) }));
}

export async function loadSearchableChunks(scope?: CorpusScope): Promise<
  Array<{
    chunk: ChunkRow;
    title: string;
    slug: string;
    indexedAt: string | null;
    corpusId: string;
  }>
> {
  const parsed = scope ?? parseCorpusScope(SEED_CORPUS_ID);
  if (vercelWithoutDatabase()) return memory.loadSearchableChunks(parsed);
  try {
    const sql = await getSql();
    const rows =
      parsed.kind === "all"
        ? await sql<
            ChunkRow & {
              title: string;
              slug: string;
              indexed_at: string | null;
              doc_corpus: string;
            }
          >`
        select c.*, d.title, d.slug, d.indexed_at, d.corpus_id as doc_corpus
        from chunks c
        join documents d on d.id = c.document_id
        order by c.ordinal asc
      `
        : await sql<
            ChunkRow & {
              title: string;
              slug: string;
              indexed_at: string | null;
              doc_corpus: string;
            }
          >`
        select c.*, d.title, d.slug, d.indexed_at, d.corpus_id as doc_corpus
        from chunks c
        join documents d on d.id = c.document_id
        where d.corpus_id = ${parsed.corpusId}
        order by c.ordinal asc
      `;
    return rows.map((row) => ({
      chunk: {
        id: row.id,
        document_id: row.document_id,
        ordinal: row.ordinal,
        text: row.text,
        token_count: row.token_count,
        heading: row.heading,
        embedding: getStorageStatus().denseAvailable ? row.embedding : null,
        embedding_model: getStorageStatus().denseAvailable ? row.embedding_model : null,
        content_hash: row.content_hash,
        created_at: row.created_at,
        filepath: row.filepath ?? null,
        language: row.language ?? null,
        symbol: row.symbol ?? null,
        chunk_kind: row.chunk_kind ?? "prose",
        corpus_id: row.corpus_id || row.doc_corpus || SEED_CORPUS_ID,
        char_start: row.char_start ?? null,
      },
      title: row.title,
      slug: row.slug,
      indexedAt: row.indexed_at,
      corpusId: row.doc_corpus || row.corpus_id || SEED_CORPUS_ID,
    }));
  } catch (err) {
    if (dbUnavailable(err)) return memory.loadSearchableChunks(parsed);
    throw err;
  }
}

/** Indexed primary-key fetch for graph candidates. Never loads the full chunk corpus. */
export async function loadChunksByIds(ids: string[], scope: CorpusScope): Promise<import("./retrieve-core").SearchRow[]> {
  if (!ids.length) return [];
  if (ids.length > 256) throw new Error("Graph candidate limit exceeded");
  if (vercelWithoutDatabase()) return memory.loadChunksByIds(ids, scope);
  const sql = await getSql();
  const rows = await sql.query<ChunkRow & {title:string;slug:string;indexed_at:string|null;doc_corpus:string}>(
    `select c.*, d.title, d.slug, d.indexed_at, d.corpus_id as doc_corpus from chunks c
     join documents d on d.id=c.document_id where c.id = any($1::text[])
     and ($2::text = 'all' or d.corpus_id=$3::text)`, [ids,scope.kind,scope.kind==='corpus'?scope.corpusId:null]);
  return rows.map(row=>({chunk:{...row, corpus_id:row.doc_corpus},title:row.title,slug:row.slug,indexedAt:row.indexed_at,corpusId:row.doc_corpus}));
}

export async function pendingEmbeddingCount(expectedModel = EMBEDDING_MODEL): Promise<number> {
  if (!getStorageStatus().denseAvailable) return 0;
  if (vercelWithoutDatabase()) return memory.pendingEmbeddingCount(expectedModel);
  const sql = await getSql();
  const rows = await sql<{ n: number }>`
    select count(*)::int as n
    from chunks
    where embedding is null
       or coalesce(embedding_model, '') <> ${expectedModel}
  `;
  return rows[0]?.n ?? 0;
}

export async function recordTrace(input: {
  question: string;
  retrievalMode: string;
  answer: string;
  refused: boolean;
  model: string;
  embeddingModel: string;
  layerLatencies: Record<string, number>;
  citationCount: number;
  totalLatencyMs: number;
}): Promise<void> {
  if (vercelWithoutDatabase()) return memory.recordTrace(input);
  const sql = await getSql();
  await sql`
    insert into query_traces (
      id, question, retrieval_mode, answer_preview, refused, model, embedding_model,
      layer_latencies, citation_count, total_latency_ms
    ) values (
      ${crypto.randomUUID()},
      ${input.question.slice(0, 240)},
      ${input.retrievalMode},
      ${input.answer.slice(0, 280)},
      ${input.refused},
      ${input.model},
      ${input.embeddingModel},
      ${JSON.stringify(input.layerLatencies)},
      ${input.citationCount},
      ${Math.round(input.totalLatencyMs)}
    )
  `;
  const extra = await sql<{ id: string }>`
    select id from query_traces order by created_at desc offset 80
  `;
  for (const row of extra) {
    await sql`delete from query_traces where id = ${row.id}`;
  }
}

export async function recentTraces(limit = 8) {
  if (vercelWithoutDatabase()) return memory.recentTraces(limit);
  const sql = await getSql();
  return sql<{
    id: string;
    question: string;
    retrieval_mode: string;
    refused: boolean;
    model: string | null;
    citation_count: number;
    total_latency_ms: number;
    created_at: string;
  }>`
    select id, question, retrieval_mode, refused, model, citation_count, total_latency_ms, created_at
    from query_traces
    order by created_at desc
    limit ${limit}
  `;
}

export async function deleteDocument(id: string): Promise<void> {
  if (vercelWithoutDatabase()) return memory.deleteDocument(id);
  const sql = await getSql();
  await sql`delete from documents where id = ${id} and source_type <> ${"seed"}`;
}
