import { useEffect, useId, useState } from "react";
import { asks, describe, NOTHING, stillAsks, type Said } from "@/lib/explain";
import { openWith, type Review } from "@/lib/pr-review-run";

/** Three questions about your own pull request, before a maintainer has to ask them. Your words, never ours. */
export function SayFirst({ r }: { r: Review }) {
  const id = useId(), key = `say:${r.repo}#${r.number || r.url}`, all = asks(r);
  const [said, setSaid] = useState<Said>(NOTHING), [left, setLeft] = useState<Partial<Record<keyof Said, true>>>({}), [copied, setCopied] = useState(false);
  // Half an answer survives a refresh, on this device only.
  useEffect(() => { try { const was = window.sessionStorage.getItem(key); if (was) setSaid({ ...NOTHING, ...(JSON.parse(was) as Said) }); } catch { /* it starts empty */ } }, [key]);
  const write = (q: keyof Said, text: string) => { const now = { ...said, [q]: text }; setSaid(now); try { window.sessionStorage.setItem(key, JSON.stringify(now)); } catch { /* it still works without being kept */ } };
  const open = all.map((q) => ({ q, still: said[q.id].trim() ? stillAsks(q.id, said[q.id], r) : "" })), ready = open.every((o) => o.still === null), done = open.filter((o) => o.still === null).length;
  const form = r.number ? null : openWith(r, describe(said, r));
  const copy = async () => { try { await navigator.clipboard.writeText(describe(said, r)); setCopied(true); window.setTimeout(() => setCopied(false), 1600); } catch { setCopied(false); } };
  return (
    <section className="say" aria-labelledby={`${id}-h`}>
      <header>
        <h3 id={`${id}-h`}>{r.number ? "Is it yours? Say it before they ask." : "Say it before they ask."}</h3>
        <p>AI can write the fix. The maintainer still asks you why. Answer here first, and your description is written, in your words.</p>
      </header>
      <ol>{open.map(({ q, still }) => (
        <li key={q.id} data-done={still === null || undefined}>
          <label htmlFor={`${id}-${q.id}`}>{q.ask}</label>
          <textarea id={`${id}-${q.id}`} rows={2} value={said[q.id]} onChange={(e) => write(q.id, e.target.value)} onBlur={() => setLeft((l) => ({ ...l, [q.id]: true }))} aria-describedby={`${id}-${q.id}-s`} maxLength={1200} />
          <p id={`${id}-${q.id}-s`} data-still={(still && left[q.id]) || undefined}>{(still && left[q.id] ? still : q.hint).split(/`([^`]+)`/).map((t, i) => (i % 2 ? <code key={i}>{t}</code> : t))}</p>
        </li>))}</ol>
      <footer>
        {form && ready && <a className="pg-go" href={form} target="_blank" rel="noreferrer">Open it on GitHub</a>}
        <button type="button" className={ready && !form ? "pg-go" : "pg-line"} disabled={!done} onClick={() => void copy()}>{copied ? "Copied" : "Copy as the description"}</button>
        <p role="status">{ready ? "Every answer points at your change. Whether it's right is theirs to say." : `${done} of ${all.length} point at your change so far.`}</p>
      </footer>
    </section>
  );
}
