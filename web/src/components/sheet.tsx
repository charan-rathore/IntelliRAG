import { Fragment, type CSSProperties, type ReactNode } from "react";
import type { Mark } from "@/lib/proofread";

/**
 * An answer on a sheet of paper, marked by hand. Right things get a tick you
 * can follow to the line. Wrong ones are ringed, with a note in the margin.
 */
export function Sheet({ answer, marks, repo, commit, by }: { answer: string; marks: Mark[]; repo: string; commit: string | null; by?: string }) {
  const right = marks.filter((m) => m.verdict === "found").length, sure = marks.filter((m) => m.verdict !== "unsure").length;
  return (
    <div className="stack"><article className="sheet" aria-label={`The answer about ${repo}, marked`}>
      <Pencil />
      <header>
        <p>{repo}{commit ? <> at <a href={`https://github.com/${repo}/tree/${commit}`} target="_blank" rel="noreferrer">{commit.slice(0, 7)}</a></> : null}{by ? <><br />{by}</> : null}</p>
        {sure > 0 && <strong className="grade" aria-label={`${right} of ${sure} found`}>{right}/{sure}<Stroke d={RINGS[1]!} order={marks.length} /></strong>}
      </header>
      {blocks(answer).map((b) => {
        const notes = marks.map((m, order) => ({ ...m, order })).filter((m) => m.at[0] >= b.from && m.at[0] < b.to && worthANote(m));
        return (
          <div className="sheet-row" key={b.from}>
            <Block b={b} answer={answer} marks={marks} repo={repo} commit={commit} />
            {notes.length > 0 && <ul>{notes.map((m) => <li key={m.at[0]} data-v={m.verdict} style={{ "--o": m.order } as CSSProperties}><Note m={m} repo={repo} commit={commit} /></li>)}</ul>}
          </div>
        );
      })}
      <footer>{verdictOn(marks)}</footer>
    </article></div>
  );
}

/** What a person would write at the bottom of the page. */
function verdictOn(marks: Mark[]): string {
  const gone = marks.filter((m) => m.verdict === "missing").length, moved = marks.filter((m) => m.verdict === "elsewhere").length;
  if (!marks.length) return "Nothing here names a file, function or command, so there was nothing to look up.";
  if (!gone && !moved) return "Everything I could look up is real. Whether the reasoning is right is still yours to judge.";
  return [gone && `${gone === 1 ? "The one in red isn't" : `The ${gone} in red aren't`} in the repo.`, moved && `${moved} ${moved === 1 ? "is" : "are"} in another file.`, "Ask it to look again."].filter(Boolean).join(" ");
}

/** A ring already says "not here". A note is for what the ring can't say. */
const worthANote = (m: Mark) => m.verdict === "elsewhere" || m.verdict === "unsure" || (m.verdict === "missing" && (!!m.closest || m.rule === "quote"));
const short = (path: string) => (path.length > 34 ? `…/${path.split("/").slice(-2).join("/")}` : path);
function Note({ m, repo, commit }: { m: Mark; repo: string; commit: string | null }): ReactNode {
  const name = short(m.text.replace(/\(.*$/s, "()"));
  if (m.verdict === "missing") {
    const real = m.closest && !m.closest.includes(" ") && (m.rule === "path" ? <a href={lineOf(repo, commit, { path: m.closest })} target="_blank" rel="noreferrer">{short(m.closest)}</a> : m.closest);
    return m.rule === "quote" ? "The docs don't say this." : m.closest?.includes(" ends at ") ? `${short(m.closest)}.` : <>did it mean {real}?</>;
  }
  if (m.verdict === "elsewhere") return <>{name} is in <a href={lineOf(repo, commit, m.place)} target="_blank" rel="noreferrer">{short(m.place.path)}</a></>;
  return m.verdict === "unsure" ? <>{m.why}</> : null;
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

function Block({ b, answer, marks, repo, commit }: { b: B; answer: string; marks: Mark[]; repo: string; commit: string | null }) {
  const lead = b.kind === "h" ? /^#{1,6}\s+/ : b.kind === "li" ? /^\s*[-*+]\s+/ : b.kind === "quote" ? /^\s*>\s?/ : /^/, from = b.from + (lead.exec(answer.slice(b.from, b.to))?.[0].length ?? 0);
  const show = (text: string, m?: Mark, key?: number) => (m ? <Marked key={key} m={m} order={marks.indexOf(m)} repo={repo} commit={commit}>{text}</Marked> : <Fragment key={key}>{text}</Fragment>);
  const quote = marks.find((m) => m.rule === "quote" && m.at[0] >= b.from && m.at[0] < b.to);
  let inside: ReactNode;
  if (b.kind === "pre" || quote) {
    const here = marks.filter((m) => m !== quote && m.at[0] >= from && m.at[1] <= b.to), parts: ReactNode[] = [];
    let at = from;
    for (const m of here) { parts.push(answer.slice(at, m.at[0]), show(answer.slice(...m.at), m, m.at[0])); at = m.at[1]; }
    parts.push(answer.slice(at, b.to).replace(/\n>\s?/g, "\n"));
    inside = quote ? show(answer.slice(from, b.to).replace(/\n>\s?/g, " "), quote) : parts;
  } else {
    const parts: ReactNode[] = [];
    let at = from;
    for (const m of answer.slice(from, b.to).matchAll(/(`+)(.+?)\1(?!`)|\*\*(.+?)\*\*|\[([^\]]*)\]\(([^)\s]+)\)/g)) {
      const i = from + m.index;
      parts.push(answer.slice(at, i));
      if (m[2] !== undefined) { const mark = marks.find((x) => x.at[0] >= i && x.at[1] <= i + m[0].length); parts.push(mark ? show(m[2].trim(), mark, i) : <code key={i}>{m[2].trim()}</code>); }
      else if (m[3] !== undefined) parts.push(<b key={i}>{m[3].replace(/`/g, "")}</b>);
      else { const mark = marks.find((x) => x.at[0] === i); parts.push(mark ? show(m[4]!.replace(/`/g, ""), mark, i) : m[4]!.replace(/`/g, "")); }
      at = i + m[0].length;
    }
    parts.push(answer.slice(at, b.to));
    inside = parts;
  }
  return b.kind === "h" ? <h2>{inside}</h2> : b.kind === "pre" ? <pre>{inside}</pre> : b.kind === "quote" ? <blockquote>{inside}</blockquote> : <p data-li={b.kind === "li" || undefined}>{inside}</p>;
}

/* ---------------------------------------------------------- the pencil ---- */

/** Drawn by hand, then scaled to the word. A pen never closes a ring exactly where it began. */
export const RINGS = [
  "M14 6C40 1 74 1 92 8 101 13 101 27 88 33 66 40 24 40 9 33-2 27 0 12 18 5 30 1 48 1 60 3",
  "M20 4C48 0 80 2 94 11 103 19 97 32 80 36 54 41 20 39 6 30-4 21 4 8 26 4 36 2 44 2 52 4",
  "M8 14C16 2 62-1 86 5 104 11 102 28 86 34 60 41 20 38 7 31-3 24 2 12 14 7",
  "M24 3C54-1 88 3 96 14 101 26 84 36 54 38 26 39 2 34 1 21 1 11 12 5 34 3 50 1 66 3 76 6",
];
const TICKS = ["M2 9C4 11 5 13 6 16 9 9 13 4 19 1", "M1 10C3 11 5 14 6 17 8 10 12 5 18 2", "M2 8C4 10 6 13 7 15 9 9 14 3 20 1"];
export const Stroke = ({ d, order }: { d: string; order: number }) => <svg className="loop" viewBox="-4 -4 108 50" preserveAspectRatio="none" aria-hidden="true" style={{ "--o": order } as CSSProperties}><path d={d} pathLength={1} /></svg>;

function Marked({ m, order, repo, commit, children }: { m: Mark; order: number; repo: string; commit: string | null; children: string }) {
  // A ring only goes round one line. Longer things are underlined instead.
  const long = children.length > 30 || undefined;
  const text = m.rule === "quote" ? <span>{children}</span> : <code>{children}</code>;
  if (m.verdict !== "found") return <mark data-v={m.verdict} data-long={long}>{text}{m.verdict === "unsure" || long ? m.verdict === "unsure" && <i aria-hidden="true">?</i> : <Stroke d={RINGS[order % RINGS.length]!} order={order} />}</mark>;
  const where = `${m.place.path}${m.place.line ? `:${m.place.line}` : ""}`;
  return (
    <a className="ok" data-long={long} href={lineOf(repo, commit, m.place)} target="_blank" rel="noreferrer" title={where}>
      {text}{"\u2060"}<svg viewBox="0 0 21 18" role="img" aria-label={`found at ${where}`} style={{ "--o": order } as CSSProperties}><path d={TICKS[order % TICKS.length]} pathLength={1} /></svg>
    </a>
  );
}
/** Graphite catches on paper: the line wavers a little and skips. */
export const Pencil = () => (
  <svg width="0" height="0" aria-hidden="true" style={{ position: "absolute" }}>
    <filter id="graphite" x="-20%" y="-20%" width="140%" height="140%">
      <feTurbulence type="fractalNoise" baseFrequency="0.7" numOctaves="2" seed="4" result="grain" />
      <feDisplacementMap in="SourceGraphic" in2="grain" scale="1.6" result="shaky" />
      <feColorMatrix in="grain" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -3.2 2.7" result="tooth" />
      <feComposite in="shaky" in2="tooth" operator="in" />
    </filter>
  </svg>
);
