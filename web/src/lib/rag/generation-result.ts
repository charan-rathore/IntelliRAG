/** Provider completion is a protocol outcome, not just a string of tokens. */
export type GenerationFailure = "output_budget_exhausted" | "content_filtered" | "empty_output" | "incomplete_stream" | "invalid_response" | "unexpected_stop";
export class GenerationError extends Error {
  /** Text the model produced before it stopped, for a budget stop: the answer so far. */
  partial?: string;
  constructor(public reason: GenerationFailure, public usage?: Record<string, unknown>) {
    const messages: Record<GenerationFailure, string> = {
      output_budget_exhausted: "The answer exceeded the model's output budget. It was not saved as a complete answer.",
      content_filtered: "The provider blocked this answer. Try a different question.",
      empty_output: "The model completed without an answer. Try again.",
      incomplete_stream: "The answer stream ended before completion. Try again.",
      invalid_response: "The provider returned an invalid answer event. Try again.",
      unexpected_stop: "The model stopped without completing an answer. Try again.",
    };
    super(messages[reason]);
  }
}
export type Completion = { text: string; stopReason?: string | null; usage?: Record<string, unknown>; /** The model the provider says answered. */ served?: string };
export function validateCompletion(result: Completion): string {
  const stop = result.stopReason?.toLowerCase();
  if (stop === "length" || stop === "max_tokens" || stop === "max_output_tokens") {
    const error = new GenerationError("output_budget_exhausted", result.usage);
    error.partial = result.text;
    throw error;
  }
  if (["content_filter", "safety", "recitation", "blocklist", "prohibited_content", "spii", "language", "escalation"].includes(stop ?? "")) throw new GenerationError("content_filtered", result.usage);
  if (!stop) throw new GenerationError("incomplete_stream", result.usage);
  if (stop !== "stop") throw new GenerationError("unexpected_stop", result.usage);
  if (!result.text.trim()) throw new GenerationError("empty_output", result.usage);
  return result.text.trim();
}
const bare = (model: string) => model.replace(/^(?:models|[\w.-]+)\//, "").toLowerCase();
/** The same model, or a dated or numbered release of it ("x-pro" and "x-pro-002", never "x-pro" and "x-pro-lite"). */
export function sameModel(asked: string, served: string): boolean {
  const a = bare(asked), b = bare(served);
  return a === b || (b.startsWith(a) && /^[-:@](?:\d{2,}(?:-\d{2}){0,2}|latest|(?:preview|exp)(?:-\d[\d-]*)?)$/.test(b.slice(a.length)));
}
/**
 * What to store as the model behind an answer: the name we asked for, and the
 * name that came back when it differs. A provider can still report the wrong
 * name, so this catches an open swap, not a hidden one.
 */
export function recordedModel(asked: string, served: Iterable<string>): string {
  const others = [...new Set(served)].filter((m) => bare(m) !== bare(asked));
  if (!others.length) return asked;
  return `${asked} (${others.every((m) => sameModel(asked, m)) ? "served as" : "answered by"} ${others.join(", ")})`;
}
export function decodeCompletion(value: unknown, provider: "google" | "openai", streaming = false): Completion {
  if (!value || typeof value !== "object") throw new GenerationError("invalid_response");
  const body = value as Record<string, unknown>;
  const usage = (provider === "google" ? body.usageMetadata : body.usage) as Record<string, unknown> | undefined;
  if (body.error) throw new GenerationError("invalid_response", usage);
  const named = provider === "google" ? body.modelVersion : body.model;
  const served = typeof named === "string" && named ? named.slice(0, 120) : undefined;
  const answerText = (text: unknown): string => {
    if (text == null) return "";
    if (typeof text !== "string") throw new GenerationError("invalid_response", usage);
    return text;
  };
  if (provider === "google") {
    const candidates = body.candidates as Array<{ finishReason?: string; content?: { parts?: Array<{ text?: string; thought?: boolean }> } }> | undefined;
    const feedback = body.promptFeedback as { blockReason?: string } | undefined;
    if (feedback?.blockReason) throw new GenerationError("content_filtered", usage);
    return { text: candidates?.[0]?.content?.parts?.filter(p => !p.thought).map(p => answerText(p.text)).join("") ?? "", stopReason: candidates?.[0]?.finishReason, usage, served };
  }
  const choices = body.choices as Array<{ error?: unknown; finish_reason?: string | null; delta?: { content?: string | null }; message?: { content?: string } }> | undefined;
  if (choices?.[0]?.error) throw new GenerationError("invalid_response", usage);
  return { text: answerText(streaming ? choices?.[0]?.delta?.content ?? choices?.[0]?.message?.content : choices?.[0]?.message?.content), stopReason: choices?.[0]?.finish_reason, usage, served };
}
/** SSE framing handles split chunks, CRLF and an unterminated final event. */
export async function readGenerationStream(body: ReadableStream<Uint8Array>, provider: "google" | "openai", onToken: (text: string) => void, onServed?: (model: string) => void): Promise<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let buffer = "";
  let previousCR = false;
  const append = (text: string) => {
    if (!text) return;
    // CR is a complete SSE line ending; a following LF belongs to that CR,
    // even when the two bytes arrive in separate response chunks.
    if (previousCR && text.startsWith("\n")) text = text.slice(1);
    previousCR = text.endsWith("\r");
    buffer += text.replace(/\r\n?/g, "\n");
  };
  const result: Completion = { text: "" };
  const consume = (event: string) => {
    const data = event.split("\n").filter(l => l.startsWith("data:")).map(l => l.slice(5).trim()).join("\n");
    if (!data || data === "[DONE]") return;
    let parsed: unknown;
    try { parsed = JSON.parse(data); } catch { throw new GenerationError("invalid_response", result.usage); }
    const next = decodeCompletion(parsed, provider, true);
    if (next.usage) result.usage = next.usage;
    if (next.served && next.served !== result.served) onServed?.((result.served = next.served));
    // A terminal finish reason ends the answer. Text after it is a corrupted
    // completion, not more answer: reject instead of appending it to the
    // saved answer or emitting it as a token. Empty/usage-only trailers
    // after the terminal event remain valid.
    if (result.stopReason && next.text) throw new GenerationError("invalid_response", result.usage);
    if (next.stopReason) {
      if (result.stopReason && result.stopReason.toLowerCase() !== next.stopReason.toLowerCase()) {
        throw new GenerationError("invalid_response", result.usage);
      }
      result.stopReason = next.stopReason;
    }
    result.text += next.text;
    if (next.text) onToken(next.text);
  };
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      append(decoder.decode(value, { stream: true }));
      let end: number;
      while ((end = buffer.indexOf("\n\n")) >= 0) { consume(buffer.slice(0, end)); buffer = buffer.slice(end + 2); }
    }
    append(decoder.decode());
    if (buffer.trim()) consume(buffer);
    return validateCompletion(result);
  } catch (error) {
    if (error instanceof GenerationError) { error.usage ??= result.usage; throw error; }
    if (error instanceof TypeError && "code" in error && error.code === "ERR_ENCODING_INVALID_ENCODED_DATA") throw new GenerationError("invalid_response", result.usage);
    if (error instanceof Error && (error.name === "AbortError" || error.name === "TimeoutError")) throw error;
    throw new GenerationError("incomplete_stream", result.usage);
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}
