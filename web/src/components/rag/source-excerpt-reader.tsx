import { useEffect, useRef, useState } from "react";
import { MAX_SOURCE_EXCERPT_LENGTH, citedHighlight, excerptHref, normalizeSourceBody, type SourceExcerpt } from "@/lib/rag/source-excerpt";

type Doc = Pick<SourceExcerpt, "slug" | "version"> & { id: string; body: string; title: string };
type Selection = SourceExcerpt & { text: string };
type Result = { kind: "excerpt" | "answer" | "unsupported"; answer?: string; citation: { title: string; version: number; text: string; firstLine: number; lastLine: number } };
const explanation = "What does this excerpt mean in plain language?";

export function SourceExcerptReader({
  doc,
  highlight = null,
}: {
  doc: Doc;
  /** A citation's range and the version it was measured in: open with exactly this passage marked and in view. */
  highlight?: { start: number; end: number; version?: number } | null;
}) {
  const article = useRef<HTMLElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const request = useRef<AbortController | null>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [notice, setNotice] = useState("");
  const [active, setActive] = useState<Selection | null>(null);
  const [question, setQuestion] = useState(explanation);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const body = normalizeSourceBody(doc.body);
  const markRef = useRef<HTMLElement>(null);
  const cited = highlight ? citedHighlight(doc, highlight) : null;
  const marked = cited?.kind === "marked" ? cited : null;
  const citationNotice =
    cited?.kind === "stale"
      ? `This passage was cited in version ${cited.citedVersion}. The source is now version ${doc.version}, so the old range is not marked.`
      : cited?.kind === "unverified"
        ? "This link does not say which version it was cited in, so the passage is not marked."
        : cited?.kind === "invalid"
          ? "This citation's range does not fit the source, so nothing is marked."
          : null;

  useEffect(() => {
    // The passage the citation pointed at, not the top of the document.
    markRef.current?.scrollIntoView({ block: "center" });
  }, [marked?.marked]);

  useEffect(() => {
    const update = () => {
      const root = article.current;
      const native = window.getSelection();
      if (!root || !native || native.isCollapsed || native.rangeCount !== 1) return;
      const range = native.getRangeAt(0);
      if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) {
        if (native.toString().trim()) {
          setSelection(null);
          setNotice("");
        }
        return;
      }
      const prefix = document.createRange();
      prefix.selectNodeContents(root);
      prefix.setEnd(range.startContainer, range.startOffset);
      const start = prefix.toString().length;
      const text = range.toString();
      if (!text.trim()) return;
      if (text.length > MAX_SOURCE_EXCERPT_LENGTH) {
        setSelection(null);
        setNotice("Select a shorter passage to ask about it.");
        return;
      }
      if (body.slice(start, start + text.length) !== text) return;
      setNotice("");
      setSelection({ slug: doc.slug, documentId: doc.id, version: doc.version, start, end: start + text.length, text });
    };
    update();
    document.addEventListener("selectionchange", update);
    return () => {
      document.removeEventListener("selectionchange", update);
      request.current?.abort();
    };
  }, [body, doc.id, doc.slug, doc.version]);

  useEffect(() => {
    if (active) composer.current?.focus();
  }, [active]);

  function setExcerpt(next: Selection | null) {
    request.current?.abort();
    request.current = null;
    setBusy(false);
    setActive(next);
    setQuestion(explanation);
    setResult(null);
    setError("");
    setSelection(null);
    setNotice("");
  }

  async function ask(event: React.FormEvent) {
    event.preventDefault();
    if (!active || !question.trim() || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setResult(null);
    setError("");
    const { slug, documentId, version, start, end } = active;
    try {
      const response = await fetch("/api/query", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: question.trim(), sourceExcerpt: { slug, documentId, version, start, end } }),
        signal: controller.signal,
      });
      const data = await response.json().catch(() => null);
      if (controller.signal.aborted) return;
      if (!response.ok || !data) throw new Error(data?.error || "Could not ask about this excerpt.");
      setResult(data as Result);
    } catch (error) {
      if (!controller.signal.aborted) setError(error instanceof Error ? error.message : "Could not ask about this excerpt.");
    } finally {
      if (request.current === controller) {
        request.current = null;
        setBusy(false);
      }
    }
  }

  return (
    <>
      {citationNotice && <p role="status" className="mt-8 text-sm text-muted">{citationNotice}</p>}
      <p className="mt-8 text-sm text-muted">Select a passage. On a phone, touch and hold a word, then adjust the handles.</p>
      <article ref={article} className="mt-3 select-text whitespace-pre-wrap text-[15px] leading-relaxed text-fg">
        {marked ? (
          <>
            {marked.before}
            <mark ref={markRef} data-cited-passage className="bg-highlight/60 text-fg">
              {marked.marked}
            </mark>
            {marked.after}
          </>
        ) : (
          body
        )}
      </article>
      {(selection || notice) && (
        <div className="sticky bottom-3 z-10 mt-3 w-fit max-w-full rounded-xl border border-border bg-surface px-3 py-1 shadow-lg">
          {notice ? <p role="status" className="py-2 text-sm text-muted">{notice}</p> : <>
            <button type="button" className="min-h-11 text-sm font-semibold text-primary" onClick={() => setExcerpt(selection)}>Ask about this selection</button>
            <button type="button" aria-label="Dismiss selected passage" className="ml-3 min-h-11 min-w-11 text-sm text-muted" onClick={() => setSelection(null)}>Dismiss</button>
          </>}
        </div>
      )}
      {active && (
        <section className="mt-8 rounded-xl border border-border p-4" aria-label="Ask about the excerpt">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-semibold text-fg">Ask about this excerpt</h2>
            <button type="button" className="min-h-11 text-sm text-muted" onClick={() => setExcerpt(null)}>Clear excerpt</button>
          </div>
          <p className="text-xs text-muted">{doc.title} · v{active.version}</p>
          <blockquote className="mt-2 max-h-36 overflow-auto whitespace-pre-wrap rounded-lg border border-border p-3 text-sm text-fg">{active.text}</blockquote>
          <form className="mt-4 space-y-2" onSubmit={ask}>
            <label htmlFor="excerpt-question" className="block text-sm text-fg">Your question about this excerpt</label>
            <textarea ref={composer} id="excerpt-question" className="w-full rounded-lg border border-border bg-surface p-2 text-fg" maxLength={4000} rows={2} value={question} onChange={(event) => setQuestion(event.target.value)} />
            <button type="submit" className="min-h-11 rounded-lg border border-border px-3 text-sm font-semibold text-primary" disabled={busy || !question.trim()}>{busy ? "Checking excerpt…" : "Ask IntelliRAG"}</button>
          </form>
          <div aria-live="polite">
            {error && <p className="mt-3 text-sm text-muted">{error}</p>}
            {result && <>
              <p className="mt-4 whitespace-pre-wrap text-sm text-fg">
                {result.kind === "answer" ? result.answer : result.kind === "unsupported" ? "Not enough information in this excerpt to answer." : "A model is not configured here. The quote above is source text, not a generated explanation."}
              </p>
              <p className="mt-2 text-xs text-muted">
                Source:{" "}
                <a
                  className="text-primary underline"
                  href={excerptHref(doc.slug, active.start, active.end, active.version)}
                >
                  {result.citation.title}
                </a>{" "}
                · v{result.citation.version} · lines {result.citation.firstLine}–{result.citation.lastLine}
              </p>
            </>}
          </div>
        </section>
      )}
    </>
  );
}
