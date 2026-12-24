import { useEffect, useRef, useState } from "react";

type Stop = { does: boolean; says: string };
/** What each does today for someone's first pull request. The two rivals' cells come from their own help pages (SOURCES). */
const STOPS = ["Find an issue nobody's on", "Understand the code", "Hear “it doesn't say”", "Write the fix"];
const LANES: Array<{ name: string; stops: [Stop, Stop, Stop, Stop] }> = [
  { name: "ChatGPT", stops: [
    { does: false, says: "You connect GitHub, then remember to ask if someone's already on it." },
    { does: true, says: "Reads and cites the repos you've connected." },
    { does: false, says: "May answer anyway. You check." },
    { does: true, says: "Writes code well." },
  ] },
  { name: "Claude", stops: [
    { does: false, says: "In chat it sees a repo's files, not its issues or pull requests." },
    { does: true, says: "Reads the repos you add." },
    { does: false, says: "May answer anyway. You check." },
    { does: true, says: "Writes code well, and Claude Code opens the pull request." },
  ] },
  { name: "IntelliRAG", stops: [
    { does: true, says: "Reads the open pull requests first, and leaves out issues already being fixed. No sign-in." },
    { does: true, says: "Quotes the exact line and links to it." },
    { does: true, says: "Built to refuse. It caught 14 of 24 trick questions, and we're still working on it." },
    { does: false, says: "That's you, or your agent. We hand over the file, the line and the test to write." },
  ] },
];
const SOURCES = [["ChatGPT's GitHub page", "https://help.openai.com/en/articles/11145903"], ["Claude's GitHub page", "https://claude.com/docs/connectors/github"], ["our refusal test", "https://github.com/charan-rathore/IntelliRAG/tree/main/eval/refusals"]] as const;

/** Three branches off the same main. A filled commit is done for you; a hollow one is yours to do. */
export function Compare() {
  const root = useRef<HTMLElement>(null), [seen, setSeen] = useState(false), [on, setOn] = useState<number | null>(null);
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => { if (e!.isIntersecting) { setSeen(true); io.disconnect(); } }, { threshold: 0.3 });
    io.observe(root.current!); return () => io.disconnect();
  }, []);
  return (
    <section id="compare" ref={root} aria-labelledby="lp-compare" data-seen={seen || undefined}>
      <header className="band"><div>
        <h2 id="lp-compare" className="lp-h2">Why not just ask ChatGPT?</h2>
        <p className="lp-sub">For writing the fix, do. For finding out what's true about a repo, here's who does the work.</p>
      </div><p className="cmp-key"><span><i data-does />done for you</span><span><i />you do it</span></p></header>
      <div className="in cmp" onPointerLeave={() => setOn(null)}>
        <ol className="cmp-top" aria-hidden="true">{STOPS.map((s, i) => <li key={s} data-on={on === i || undefined}>{s}</li>)}</ol>
        {LANES.map((l, n) => (
          <div key={l.name} className="cmp-lane" data-us={n === 2 || undefined} style={{ ["--n" as string]: n }}>
            <h3>{l.name}</h3>
            <ol>{l.stops.map((s, i) => (
              <li key={i} data-on={on === i || undefined} data-does={s.does || undefined} style={{ ["--i" as string]: i }} onPointerEnter={() => setOn(i)}>
                <i aria-hidden="true" /><b>{STOPS[i]}</b><span className="cmp-sr">{s.does ? "Done for you. " : "You do it. "}</span><p>{s.says}</p>
              </li>
            ))}</ol>
          </div>
        ))}
        <p className="cmp-src">Checked 24 December 2026 against {SOURCES.map(([t, u], i) => <span key={u}>{i ? (i === 2 ? " and " : ", ") : ""}<a href={u}>{t}</a></span>)}.</p>
      </div>
    </section>
  );
}
