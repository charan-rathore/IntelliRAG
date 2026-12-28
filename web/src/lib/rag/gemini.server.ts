import { decodeCompletion, readGenerationStream, validateCompletion } from "./generation-result";
import { completeAnswer, continuationPrompt } from "./answer-completion";
import { localModel, streamLocal } from "./ollama.server";
import {
  EMBEDDING_DIMENSIONS,
  EMBEDDING_MODEL,
  EMBEDDING_MODEL_OPENROUTER,
  GENERATION_MODEL,
  GENERATION_MODEL_OPENROUTER,
  GENERATION_MODEL_XAI,
  type KeyProvider,
} from "./types";
import { resolveRuntime } from "./keys.server";
import { l2Normalize } from "./text";

const GEMINI_ROOT = "https://generativelanguage.googleapis.com/v1beta/models";
const OPENROUTER_ROOT = "https://openrouter.ai/api/v1";
const XAI_ROOT = "https://api.x.ai/v1";

function geminiUrl(path: string, apiKey: string, extra = "") {
  return `${GEMINI_ROOT}/${path}?key=${encodeURIComponent(apiKey)}${extra}`;
}

function openRouterHeaders(apiKey: string) {
  return {
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json",
    "X-Title": "IntelliRAG",
  };
}

export class GeminiError extends Error {
  status: number;
  /** True ONLY when status came from an actual provider HTTP response. */
  fromProviderResponse: boolean;
  /** True when the provider responded OK but the payload failed validation. */
  contractViolation: boolean;
  constructor(
    message: string,
    status = 400,
    flags?: { fromProviderResponse?: boolean; contractViolation?: boolean },
  ) {
    super(message);
    this.status = status;
    this.fromProviderResponse = flags?.fromProviderResponse ?? false;
    this.contractViolation = flags?.contractViolation ?? false;
  }
}

async function readError(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as {
      error?: { message?: string } | string;
      message?: string;
    };
    if (typeof body.error === "string") return body.error;
    return body.error?.message || body.message || res.statusText;
  } catch {
    return res.statusText;
  }
}

function documentEmbedText(title: string, text: string) {
  return `title: ${title} | text: ${text}`;
}

function queryEmbedText(query: string) {
  return `task: search result | query: ${query}`;
}

type EmbedRequest = { title?: string; text: string; task: "document" | "query" };

function formattedText(item: EmbedRequest) {
  return item.task === "query"
    ? queryEmbedText(item.text)
    : documentEmbedText(item.title || "Document", item.text);
}

function assertDimension(values: number[]) {
  if (
    values.length !== EMBEDDING_DIMENSIONS ||
    values.some((v) => !Number.isFinite(v)) ||
    !values.some((v) => v !== 0)
  ) {
    throw new GeminiError(
      `Invalid embedding: expected ${EMBEDDING_DIMENSIONS} finite values with a non-zero norm; received length ${values.length}. Re-index with ${EMBEDDING_MODEL}.`,
      502,
      { contractViolation: true },
    );
  }
  return l2Normalize(values);
}

async function embedOneGoogle(apiKey: string, item: EmbedRequest, signal?: AbortSignal): Promise<number[]> {
  const res = await fetch(geminiUrl(`${EMBEDDING_MODEL}:embedContent`, apiKey), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: `models/${EMBEDDING_MODEL}`,
      content: { parts: [{ text: formattedText(item) }] },
      outputDimensionality: EMBEDDING_DIMENSIONS,
    }),
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(20000)]) : AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new GeminiError(await readError(res), res.status, { fromProviderResponse: true });
  const body = (await res.json()) as { embedding?: { values?: number[] } };
  return assertDimension(body.embedding?.values ?? []);
}

async function embedBatchGoogle(apiKey: string, items: EmbedRequest[], signal?: AbortSignal): Promise<number[][]> {
  const requests = items.map((item) => ({
    model: `models/${EMBEDDING_MODEL}`,
    content: { parts: [{ text: formattedText(item) }] },
    outputDimensionality: EMBEDDING_DIMENSIONS,
  }));
  const res = await fetch(geminiUrl(`${EMBEDDING_MODEL}:batchEmbedContents`, apiKey), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ requests }),
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(20000)]) : AbortSignal.timeout(20000),
  });
  signal?.throwIfAborted();
  if (!res.ok) {
    if (items.length <= 8) {
      const out: number[][] = [];
      for (const item of items) out.push(await embedOneGoogle(apiKey, item, signal));
      return out;
    }
    throw new GeminiError(await readError(res), res.status, { fromProviderResponse: true });
  }
  const body = (await res.json()) as { embeddings?: Array<{ values?: number[] }> };
  const vectors = body.embeddings ?? [];
  if (vectors.length !== items.length) {
    throw new GeminiError("Embedding batch size mismatch", 502, { contractViolation: true });
  }
  return vectors.map((e) => assertDimension(e.values ?? []));
}

const OPENROUTER_EMBED_PROVIDER = {
  order: ["google-ai-studio", "google-vertex"],
  allow_fallbacks: false,
};

async function embedBatchOpenRouter(apiKey: string, items: EmbedRequest[], signal?: AbortSignal): Promise<number[][]> {
  const input = items.map(formattedText);
  const run = async (pinProvider: boolean) => {
    const res = await fetch(`${OPENROUTER_ROOT}/embeddings`, {
      method: "POST",
      headers: openRouterHeaders(apiKey),
      body: JSON.stringify({
        model: EMBEDDING_MODEL_OPENROUTER,
        input,
        dimensions: EMBEDDING_DIMENSIONS,
        encoding_format: "float",
        ...(pinProvider ? { provider: OPENROUTER_EMBED_PROVIDER } : {}),
      }),
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(20000)]) : AbortSignal.timeout(20000),
    });
    return res;
  };
  signal?.throwIfAborted();
  let res = await run(true);
  signal?.throwIfAborted();
  if (!res.ok && (res.status === 400 || res.status === 404)) {
    res = await run(false);
    signal?.throwIfAborted();
  }
  if (!res.ok) {
    if (items.length > 1 && items.length <= 8) {
      const out: number[][] = [];
      for (const item of items) {
        const one = await embedBatchOpenRouter(apiKey, [item], signal);
        out.push(one[0] ?? []);
      }
      return out;
    }
    throw new GeminiError(await readError(res), res.status, { fromProviderResponse: true });
  }
  const body = (await res.json()) as {
    data?: Array<{ embedding?: number[]; index?: number }>;
  };
  const rows = [...(body.data ?? [])].sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
  if (rows.length !== items.length) {
    throw new GeminiError("Embedding batch size mismatch", 502, { contractViolation: true });
  }
  return rows.map((row) => assertDimension(row.embedding ?? []));
}

export async function embedTexts(
  items: EmbedRequest[],
  signal?: AbortSignal,
): Promise<{ model: string; vectors: number[][]; provider: KeyProvider }> {
  signal?.throwIfAborted();
  const runtime = resolveRuntime();
  if (!runtime.embed) {
    throw new GeminiError("Add a Gemini or OpenRouter API key to embed documents", 401);
  }
  if (!items.length) {
    return { model: EMBEDDING_MODEL, vectors: [], provider: runtime.embed.provider };
  }
  const vectors =
    runtime.embed.provider === "google"
      ? await embedBatchGoogle(runtime.embed.apiKey, items, signal)
      : await embedBatchOpenRouter(runtime.embed.apiKey, items, signal);
  return { model: EMBEDDING_MODEL, vectors, provider: runtime.embed.provider };
}

export async function embedQuery(query: string, signal?: AbortSignal) {
  const { model, vectors, provider } = await embedTexts([{ text: query, task: "query" }], signal);
  return { model, vector: vectors[0] ?? [], provider };
}

function generationBody(system: string, user: string, withThinking: boolean) {
  return {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: "user", parts: [{ text: user }] }],
    generationConfig: {
      temperature: 0.1,
      maxOutputTokens: 4096,
      ...(withThinking ? { thinkingConfig: { thinkingLevel: "LOW" } } : {}),
    },
  };
}

/** A whole reply: note who answered, then judge whether it finished. */
function finished(body: unknown, provider: "google" | "openai", onServed?: (model: string) => void): string {
  const reply = decodeCompletion(body, provider);
  if (reply.served) onServed?.(reply.served);
  return validateCompletion(reply);
}

async function generateGoogle(opts: {
  apiKey: string;
  system: string;
  user: string;
  signal?: AbortSignal;
  onServed?: (model: string) => void;
}): Promise<string> {
  const run = async (withThinking: boolean) => {
    const res = await fetch(geminiUrl(`${GENERATION_MODEL}:generateContent`, opts.apiKey), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(generationBody(opts.system, opts.user, withThinking)),
      signal: opts.signal
        ? AbortSignal.any([opts.signal, AbortSignal.timeout(45000)])
        : AbortSignal.timeout(45000),
    });
    if (!res.ok) throw new GeminiError(await readError(res), res.status, { fromProviderResponse: true });
    return finished(await res.json(), "google", opts.onServed);
  };
  try {
    return await run(true);
  } catch (err) {
    if (err instanceof GeminiError && err.status === 400) return run(false);
    throw err;
  }
}

async function generateOpenRouter(opts: {
  apiKey: string;
  system: string;
  user: string;
  signal?: AbortSignal;
  onServed?: (model: string) => void;
}): Promise<string> {
  const send = async (pinProvider: boolean) =>
    fetch(`${OPENROUTER_ROOT}/chat/completions`, {
      method: "POST",
      headers: openRouterHeaders(opts.apiKey),
      body: JSON.stringify({
        model: GENERATION_MODEL_OPENROUTER,
        temperature: 0.1,
        max_tokens: 4096,
        stream: false,
        messages: [
          { role: "system", content: opts.system },
          { role: "user", content: opts.user },
        ],
        ...(pinProvider
          ? { provider: { order: ["google-ai-studio", "google-vertex"], allow_fallbacks: false } }
          : {}),
      }),
      signal: opts.signal
        ? AbortSignal.any([opts.signal, AbortSignal.timeout(45000)])
        : AbortSignal.timeout(45000),
    });
  let res = await send(true);
  if (!res.ok && (res.status === 400 || res.status === 404)) res = await send(false);
  if (!res.ok) throw new GeminiError(await readError(res), res.status, { fromProviderResponse: true });
  return finished(await res.json(), "openai", opts.onServed);
}

async function streamGoogle(opts: {
  apiKey: string;
  system: string;
  user: string;
  onToken: (text: string) => void;
  signal?: AbortSignal;
  onServed?: (model: string) => void;
}): Promise<string> {
  const run = async (withThinking: boolean) => {
    const res = await fetch(
      geminiUrl(`${GENERATION_MODEL}:streamGenerateContent`, opts.apiKey, "&alt=sse"),
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(generationBody(opts.system, opts.user, withThinking)),
        signal: opts.signal
          ? AbortSignal.any([opts.signal, AbortSignal.timeout(45000)])
          : AbortSignal.timeout(45000),
      },
    );
    if (!res.ok) throw new GeminiError(await readError(res), res.status, { fromProviderResponse: true });
    if (!res.body) return generateGoogle(opts);

    return readGenerationStream(res.body, "google", opts.onToken, opts.onServed);
  };
  try {
    return await run(true);
  } catch (err) {
    if (err instanceof GeminiError && err.status === 400) return run(false);
    throw err;
  }
}

async function streamOpenRouter(opts: {
  apiKey: string;
  system: string;
  user: string;
  onToken: (text: string) => void;
  signal?: AbortSignal;
  onServed?: (model: string) => void;
}): Promise<string> {
  const bodyFor = (pinProvider: boolean) =>
    JSON.stringify({
      model: GENERATION_MODEL_OPENROUTER,
      temperature: 0.1,
      max_tokens: 4096,
      stream: true,
      stream_options: { include_usage: true },
      messages: [
        { role: "system", content: opts.system },
        { role: "user", content: opts.user },
      ],
      ...(pinProvider
        ? { provider: { order: ["google-ai-studio", "google-vertex"], allow_fallbacks: false } }
        : {}),
    });

  const send = async (pinProvider: boolean) =>
    fetch(`${OPENROUTER_ROOT}/chat/completions`, {
      method: "POST",
      headers: openRouterHeaders(opts.apiKey),
      body: bodyFor(pinProvider),
      signal: opts.signal
        ? AbortSignal.any([opts.signal, AbortSignal.timeout(45000)])
        : AbortSignal.timeout(45000),
    });

  let res = await send(true);
  if (!res.ok && (res.status === 400 || res.status === 404)) res = await send(false);
  if (!res.ok) throw new GeminiError(await readError(res), res.status, { fromProviderResponse: true });
  if (!res.body) {
    const text = await generateOpenRouter({
      apiKey: opts.apiKey,
      onServed: opts.onServed,
      system: opts.system,
      user: opts.user,
      signal: opts.signal
        ? AbortSignal.any([opts.signal, AbortSignal.timeout(45000)])
        : AbortSignal.timeout(45000),
    });
    if (text) opts.onToken(text);
    return text;
  }

  return readGenerationStream(res.body, "openai", opts.onToken, opts.onServed);
}

async function generateXai(opts: {
  apiKey: string;
  system: string;
  user: string;
  signal?: AbortSignal;
  onServed?: (model: string) => void;
}): Promise<string> {
  const res = await fetch(`${XAI_ROOT}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${opts.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: GENERATION_MODEL_XAI,
      temperature: 0.1,
      max_tokens: 4096,
      stream: false,
      messages: [
        { role: "system", content: opts.system },
        { role: "user", content: opts.user },
      ],
    }),
    signal: opts.signal
      ? AbortSignal.any([opts.signal, AbortSignal.timeout(45000)])
      : AbortSignal.timeout(45000),
  });
  if (!res.ok) throw new GeminiError(await readError(res), res.status, { fromProviderResponse: true });
  return finished(await res.json(), "openai", opts.onServed);
}

async function streamXai(opts: {
  apiKey: string;
  system: string;
  user: string;
  onToken: (text: string) => void;
  signal?: AbortSignal;
  onServed?: (model: string) => void;
}): Promise<string> {
  const res = await fetch(`${XAI_ROOT}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${opts.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: GENERATION_MODEL_XAI,
      temperature: 0.1,
      max_tokens: 4096,
      stream: true,
      stream_options: { include_usage: true },
      messages: [
        { role: "system", content: opts.system },
        { role: "user", content: opts.user },
      ],
    }),
    signal: opts.signal
      ? AbortSignal.any([opts.signal, AbortSignal.timeout(45000)])
      : AbortSignal.timeout(45000),
  });
  if (!res.ok) throw new GeminiError(await readError(res), res.status, { fromProviderResponse: true });
  if (!res.body) {
    const text = await generateXai({
      apiKey: opts.apiKey,
      onServed: opts.onServed,
      system: opts.system,
      user: opts.user,
      signal: opts.signal
        ? AbortSignal.any([opts.signal, AbortSignal.timeout(45000)])
        : AbortSignal.timeout(45000),
    });
    if (text) opts.onToken(text);
    return text;
  }

  return readGenerationStream(res.body, "openai", opts.onToken, opts.onServed);
}

/**
 * Stream an answer; if the model runs out of output budget, keep going from
 * where it stopped, and never leave a cut-off sentence (answer-completion.ts).
 */
export async function streamGenerate(opts: {
  system: string;
  user: string;
  onToken: (text: string) => void;
  signal?: AbortSignal;
  onServed?: (model: string) => void;
}): Promise<string> {
  const result = await completeAnswer({
    turn: (soFar) => streamGenerateOnce({ ...opts, user: soFar ? continuationPrompt(opts.user, soFar) : opts.user }),
  });
  // The final event carries this text, so a shortened answer replaces the
  // cut-off tail the person saw streaming.
  return result.text;
}

async function streamGenerateOnce(opts: {
  system: string;
  user: string;
  onToken: (text: string) => void;
  signal?: AbortSignal;
  onServed?: (model: string) => void;
}): Promise<string> {
  const runtime = resolveRuntime();
  if (!runtime.generate) {
    throw new GeminiError("Add a Gemini or OpenRouter API key to generate answers", 401);
  }
  if (runtime.generate.provider === "ollama") return streamLocal(opts);
  if (runtime.generate.provider === "openrouter") {
    return streamOpenRouter({ ...opts, apiKey: runtime.generate.apiKey });
  }
  if (runtime.generate.provider === "xai") {
    return streamXai({ ...opts, apiKey: runtime.generate.apiKey });
  }
  return streamGoogle({ ...opts, apiKey: runtime.generate.apiKey });
}

export async function completeOnce(opts: {
  system: string;
  user: string;
  signal?: AbortSignal;
  onServed?: (model: string) => void;
}): Promise<string> {
  const result = await completeAnswer({ turn: (soFar) => completeOnceRaw({ ...opts, user: soFar ? continuationPrompt(opts.user, soFar) : opts.user }) });
  return result.text;
}

async function completeOnceRaw(opts: {
  system: string;
  user: string;
  signal?: AbortSignal;
  onServed?: (model: string) => void;
}): Promise<string> {
  const runtime = resolveRuntime();
  if (!runtime.generate) {
    throw new GeminiError("Add a Gemini or OpenRouter API key to generate answers", 401);
  }
  if (runtime.generate.provider === "ollama") return streamLocal({ ...opts, onToken: () => {} });
  if (runtime.generate.provider === "openrouter") {
    return generateOpenRouter({ ...opts, apiKey: runtime.generate.apiKey });
  }
  if (runtime.generate.provider === "xai") {
    return generateXai({ ...opts, apiKey: runtime.generate.apiKey });
  }
  return generateGoogle({ ...opts, apiKey: runtime.generate.apiKey });
}

export function generationModelLabel(provider: KeyProvider | null) {
  if (provider === "ollama") return `ollama/${localModel()?.model || "unavailable"}`;
  if (provider === "openrouter") return GENERATION_MODEL_OPENROUTER;
  if (provider === "xai") return GENERATION_MODEL_XAI;
  return GENERATION_MODEL;
}
