import { Fragment, useState, type CSSProperties, type ReactNode } from "react";
import type { Mark } from "@/lib/proofread";

/**
 * An answer, marked. Real names are links to their line. Invented ones are
 * struck out, with the nearest real thing written beside them. The squares on
 * top are the same names in reading order: point at one and its word lights up.
 */
export function Sheet({ answer, marks, repo, commit, by, wait, children }: { answer: string; marks: Mark[]; repo: string; commit: string | null; by?: string; /** Still looking the names up. */ wait?: boolean; children?: ReactNode }) {
  const [on, setOn] = useState<number | null>(null);
  const sure = marks.filter((m) => m.verdict !== "unsure"), right = sure.filter((m) => m.verdict === "found").length;
  return (
    <article data-stage className="sheet" data-wait={wait || undefined} aria-label={`The answer about ${repo}, ${wait ? "being checked" : "marked"}`}>
      <header>
        <p>{repo}{commit ? <> at <a href={`https://github.com/${repo}/tree/${commit}`} target="_blank" rel="noreferrer">{commit.slice(0, 7)}</a></> : null}{by ? <><br />{by}</> : null}</p>
        {sure.length > 0 && <div className="tally">
          <strong>{right} of {sure.length} {right === 1 ? "is" : "are"} real</strong>
          <span aria-hidden="true" onPointerLeave={() => setOn(null)}>{sure.map((m, i) => <i key={m.at[0]} data-v={m.verdict} data-on={on === m.at[0] || undefined} title={m.text} style={{ "--o": i } as CSSProperties} onPointerEnter={() => setOn(m.at[0])} />)}</span>
        </div>}
      </header>
      {blocks(answer).map((b) => <Block key={b.from} b={b} answer={answer} marks={marks} repo={repo} commit={commit} on={on} setOn={setOn} />)}
      <footer><p>{wait ? "Looking up every name in the code as it is today. A big repo takes about ten seconds." : verdictOn(marks)}</p>{children}</footer>
    </article>
  );
}

/** What a person would write at the bottom of the page. */
function verdictOn(marks: Mark[]): string {
  const gone = marks.filter((m) => m.verdict === "missing").length, moved = marks.filter((m) => m.verdict === "elsewhere").length;
  if (!marks.length) return "Nothing here names a file, function or command, so there was nothing to look up.";
  if (!gone && !moved) return "Everything I could look up is real. Whether the reasoning is right is still yours to judge.";
  return [gone && `${gone === 1 ? "The one struck out isn't" : `The ${gone} struck out aren't`} in the repo.`, moved && `${moved} ${moved === 1 ? "is" : "are"} in another file.`, "Ask it to look again."].filter(Boolean).join(" ");
}

const short = (path: string) => (path.length > 34 ? `…/${path.split("/").slice(-2).join("/")}` : path);
/** What the strike-out can't say by itself. Nothing, when there is nothing to add. */
function Note({ m, repo, commit }: { m: Mark; repo: string; commit: string | null }): ReactNode {
  if (m.verdict === "elsewhere") return <small>it's in <a href={lineOf(repo, commit, m.place)} target="_blank" rel="noreferrer">{short(m.place.path)}</a></small>;
  if (m.verdict !== "missing") return null;
  if (m.rule === "quote") return <small>the docs don't say this</small>;
  if (!m.closest) return null;
  if (m.closest.includes(" ends at ")) return <small>{short(m.closest)}</small>;
  return <small>{m.rule === "path" && !m.closest.includes(" ") ? <a href={lineOf(repo, commit, { path: m.closest })} target="_blank" rel="noreferrer">{short(m.closest)}</a> : m.closest}?</small>;
}
const lineOf = (repo: string, commit: string | null, p: { path: string; line?: number }) => `https://github.com/${repo}/blob/${commit ?? "HEAD"}/${p.path}${p.line ? `#L${p.line}` : ""}`;

/* ---------------------------------------------------------- the answer ---- */

type B = { kind: "h" | "p" | "li" | "pre" | "quote"; from: number; to: number };
/** The answer cut into paragraphs, each knowing where it stood, so a mark finds its words again. */
function blocks(answer: string): B[] {
  const out: B[] = [];
  let at = 0, fence = false, last: B | null = null;
  for (const line of answer.split("\n")) {
    const from = at, to = at + line.length; at = to + 1;
    if (/^\s*(?:`{3,}|~{3,})/.test(line)) { fence = !fence; last = null; continue; }
    if (!fence && !line.trim()) { last = null; continue; }
    const kind: B["kind"] = fence ? "pre" : /^#{1,6}\s/.test(line) ? "h" : /^\s*(?:[-*+]|\d+[.)])\s/.test(line) ? "li" : /^\s*>/.test(line) ? "quote" : "p";
    if (last && last.kind === kind && kind !== "h" && kind !== "li") last.to = to;
    else if (last?.kind === "li" && kind === "p") last.to = to;
    else out.push((last = { kind, from, to }));
  }
  return out;
}

function Block({ b, answer, marks, repo, commit, on, setOn }: { b: B; answer: string; marks: Mark[]; repo: string; commit: string | null; on: number | null; setOn: (at: number | null) => void }) {
  const lead = b.kind === "h" ? /^#{1,6}\s+/ : b.kind === "li" ? /^\s*[-*+]\s+/ : b.kind === "quote" ? /^\s*>\s?/ : /^/, from = b.from + (lead.exec(answer.slice(b.from, b.to))?.[0].length ?? 0);
  const show = (text: string, m?: Mark, key?: number) => (m ? <Marked key={key} m={m} order={marks.indexOf(m)} repo={repo} commit={commit} on={on === m.at[0]} setOn={setOn}>{text}</Marked> : <Fragment key={key}>{text}</Fragment>);
  const quote = marks.find((m) => m.rule === "quote" && m.at[0] >= b.from && m.at[0] < b.to);
  let inside: ReactNode;
  if (b.kind === "pre" || quote) {
    const here = marks.filter((m) => m !== quote && m.at[0] >= from && m.at[1] <= b.to), parts: ReactNode[] = [];
    let at = from;
    for (const m of here) { parts.push(answer.slice(at, m.at[0]), show(answer.slice(...m.at), m, m.at[0])); at = m.at[1]; }
    parts.push(answer.slice(at, b.to).replace(/\n>\s?/g, "\n"));
    inside = quote ? show(answer.slice(from, b.to).replace(/\n>\s?/g, " "), quote) : parts;
  } else {
    const parts: ReactNode[] = [], plain = (to: number) => answer.slice(at, to).replace(b.kind === "quote" ? /\n>\s?/g : /$^/, "\n");
    let at = from;
    for (const m of answer.slice(from, b.to).matchAll(/(`+)(.+?)\1(?!`)|\*\*(.+?)\*\*|\[([^\]]*)\]\(([^)\s]+)\)/g)) {
      const i = from + m.index;
      parts.push(plain(i));
      if (m[2] !== undefined) { const mark = marks.find((x) => x.at[0] >= i && x.at[1] <= i + m[0].length); parts.push(mark ? show(m[2].trim(), mark, i) : <code key={i}>{m[2].trim()}</code>); }
      else if (m[3] !== undefined) { const mark = marks.find((x) => x.at[0] >= i && x.at[1] <= i + m[0].length); parts.push(<b key={i}>{show(m[3].replace(/`/g, ""), mark, i)}</b>); }
      else { const mark = marks.find((x) => x.at[0] === i); parts.push(mark ? show(m[4]!.replace(/`/g, ""), mark, i) : m[4]!.replace(/`/g, "")); }
      at = i + m[0].length;
    }
    parts.push(plain(b.to));
    inside = parts;
  }
  return b.kind === "h" ? <h2>{inside}</h2> : b.kind === "pre" ? <pre>{inside}</pre> : b.kind === "quote" ? <blockquote>{inside}</blockquote> : <p data-li={b.kind === "li" || undefined}>{inside}</p>;
}

/* ----------------------------------------------------------- a name ---- */

function Marked({ m, order, repo, commit, on, setOn, children }: { m: Mark; order: number; repo: string; commit: string | null; on: boolean; setOn: (at: number | null) => void; children: string }) {
  const text = m.rule === "quote" ? <span>{children}</span> : <code>{children}</code>;
  const same = { "data-on": on || undefined, style: { "--o": order } as CSSProperties, onPointerEnter: () => setOn(m.at[0]), onPointerLeave: () => setOn(null) };
  if (m.verdict === "found") {
    const where = `${m.place.path}${m.place.line ? `:${m.place.line}` : ""}`;
    return <a className="ok" {...same} href={lineOf(repo, commit, m.place)} target="_blank" rel="noreferrer" title={where}>{text}<span className="sr-only"> (found at {where})</span></a>;
  }
  if (m.verdict === "unsure") return <mark {...same} data-v="unsure" title={m.why}>{text}<span className="sr-only"> (not sure: {m.why})</span></mark>;
  return <><mark {...same} data-v={m.verdict}>{text}<span className="sr-only">{m.verdict === "missing" ? " (not in the repo)" : " (somewhere else)"}</span></mark><Note m={m} repo={repo} commit={commit} /></>;
}
