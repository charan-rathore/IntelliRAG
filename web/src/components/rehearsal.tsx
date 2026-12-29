import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { happen, type Happening } from "./landing/squares/branch";

/**
 * One whole pull request, on a pretend project, before the real thing. Every
 * GitHub word appears at the moment you do it. Nothing leaves the page.
 */
const FILE = ["# Tea timer", "", "## How to use it", "Set it for 3 mintues.", "Press start.", "Take out the tee bag."];
const BAD = FILE[3]!, FIXED = "Set it for 3 minutes.", TEE = FILE[5]!, TEA = "Take out the tea bag.";

const SAY: Array<{ title: string; body: ReactNode }> = [
  { title: "This is someone else's project.", body: <>A <b>repository</b> is a project's folder, with every change ever made to it. Line 4 has a spelling mistake. You can't edit their copy, so press <b>Edit</b> and see what happens.</> },
  { title: "Now you have your own copy.", body: <>GitHub made it when you pressed Edit. It's called a <b>fork</b>. Break anything you like in it, theirs stays as it was. Fix the word on line 4.</> },
  { title: "Say what you changed.", body: <>A saved change with a sentence on it is a <b>commit</b>. People will read that sentence years from now, so keep it plain.</> },
  { title: "Ask them to take it.", body: <>A <b>pull request</b> shows the project your change and asks if they want it. Red is what goes, green is what comes in.</> },
  { title: "Someone answers.", body: <>This is the <b>review</b>. Being asked for a change is normal, it means they're interested. You don't start again. Save another commit to the same copy and the pull request updates itself.</> },
  { title: "Merged. That's all of it.", body: <>Your line is in their project, with your name on it. A real one takes longer, but the steps are the same. For a small fix like this you can do it all in the browser, with nothing to install.</> },
];

/** What the page's edges do at each step: your copy comes down, a commit, your copy goes up, a review, a merge. */
const ANSWER: Happening[] = ["pull", "commit", "push", "commit", "merge"];

export function Rehearsal() {
  const [at, setAt] = useState(0), [line, setLine] = useState(BAD), [note, setNote] = useState(""), [nudge, setNudge] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null), moved = useRef(false);
  const go = (to: number) => { moved.current = true; setNudge(false); setAt(to); if (to) happen(ANSWER[to - 1]!); };
  // The button you pressed is gone in the next step, so the reader moves to the new words.
  useEffect(() => { if (moved.current) heading.current?.focus({ preventScroll: true }); }, [at]);
  const save = (e: FormEvent) => { e.preventDefault(); if (/\bminutes\b/i.test(line) && !/mintues/i.test(line)) go(2); else { setNudge(true); happen("error"); } };
  const commit = (e: FormEvent) => { e.preventDefault(); go(3); };
  const title = note.trim() || "Fix spelling of minutes", fixed = at > 1 ? line.trim() || FIXED : BAD;

  return (
    <section className="reh" aria-labelledby="reh-h">
      <div className="reh-top">
        <h2 id="reh-h">Never used GitHub? Do it once here.</h2>
        <p>One spelling mistake, start to finish, in about a minute. It's a pretend project, so nothing is sent.</p>
      </div>
      <div data-stage className="mac">
        <div className="mac-bar"><i aria-hidden="true"><b /><b /><b /></i><span>{at === 0 || at === 5 ? "tea-club/tea-timer" : at < 3 ? "you/tea-timer" : "tea-club/tea-timer, pull request 1"}</span>{at === 0 && <button type="button" onClick={() => go(1)}>Edit</button>}</div>
        <div className="reh-two">
          <div className="reh-say" aria-live="polite">
            <h3 ref={heading} tabIndex={-1}>{SAY[at]!.title}</h3>
            <p>{SAY[at]!.body}</p>
            {at === 5 && <div className="reh-do"><a className="pg-go" href="#pick-a-project">Do a real one</a><button type="button" className="pg-line" onClick={() => { setLine(BAD); setNote(""); go(0); }}>Again</button></div>}
            <Graph at={at} />
          </div>
          <div className="reh-work" key={at}>
            {at === 0 && <Lines lines={FILE} hit={3} />}
            {at === 1 && <form onSubmit={save}>
              <Lines lines={FILE.slice(0, 3)} />
              <label className="reh-edit"><i>4</i><input value={line} onChange={(e) => { setLine(e.target.value); setNudge(false); }} aria-label="Line 4" spellCheck={false} autoComplete="off" maxLength={80} /></label>
              <Lines lines={FILE.slice(4)} from={5} />
              <div className="reh-do"><button type="submit" className="pg-go">Save</button>{nudge && <span role="status">Look at the last word. It should say minutes.</span>}</div>
            </form>}
            {at === 2 && <form onSubmit={commit} className="reh-form">
              <label>What did you change?<input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Fix spelling of minutes" maxLength={72} autoComplete="off" /></label>
              <div className="reh-do"><button type="submit" className="pg-go">Commit</button></div>
            </form>}
            {at === 3 && <><p className="reh-pr"><b>{title}</b><span>you want to merge 1 commit into tea-club/tea-timer</span></p>
              <Diff pairs={[[4, BAD, fixed]]} /><div className="reh-do"><button type="button" className="pg-go" onClick={() => go(4)}>Create pull request</button></div></>}
            {at === 4 && <><p className="reh-pr"><b>{title}</b><span>open, waiting for you</span></p>
              <blockquote><b>mira, who looks after tea-timer</b>Thanks for this! Line 6 says "tee". Could you fix that one too?</blockquote>
              <div className="reh-do"><button type="button" className="pg-go" onClick={() => go(5)}>Fix line 6 and commit</button></div></>}
            {at === 5 && <><p className="reh-pr" data-merged><b>{title}</b><span>mira merged 2 commits from you</span></p><Diff pairs={[[4, BAD, fixed], [6, TEE, TEA]]} /></>}
          </div>
        </div>
      </div>
    </section>
  );
}

const Lines = ({ lines, from = 1, hit }: { lines: string[]; from?: number; hit?: number }) => <div className="reh-lines">{lines.map((l, i) => <div key={i} className="ln" data-hit={hit === i || undefined}><i>{from + i}</i><code>{l || " "}</code></div>)}</div>;
const Diff = ({ pairs }: { pairs: Array<[number, string, string]> }) => <div className="reh-lines">{pairs.map(([n, was, is]) => <div key={n}><div className="ln" data-sign="-"><i>{n}</i><code>{was}</code></div><div className="ln" data-sign="+"><i /><code>{is}</code></div></div>)}</div>;

/** Where your change is right now. The line grows with every step, and nothing on it moves for show. */
function Graph({ at }: { at: number }) {
  const words = ["their copy", "your copy appears", "your change, not saved yet", "your change is on your copy", "their answer, then your second commit", "your change is in theirs"];
  return (
    <svg className="reh-graph" viewBox="0 0 360 96" role="img" aria-label={`Picture of the change so far: ${words[at]}.`} data-at={at}>
      <path className="g-main" d="M12 24H348" />
      {at > 0 && <path key="fork" className="g-you" pathLength={1} d={`M72 24C92 24 92 72 116 72H${at > 4 ? 262 : at > 2 ? 216 : at > 1 ? 150 : 132}`} />}
      {at > 4 && <path key="merge" className="g-you" pathLength={1} d="M262 72C286 72 284 24 306 24" />}
      {[24, 48, 72].map((x) => <circle key={x} className="g-old" cx={x} cy={24} r={5} />)}
      {at > 2 && <circle key="c1" className="g-new" cx={168} cy={72} r={6} />}
      {at > 4 && <circle key="c2" className="g-new" cx={228} cy={72} r={6} />}
      {at > 4 && <circle key="m" className="g-merge" cx={306} cy={24} r={8} />}
      <text x={12} y={9}>theirs</text>{at > 0 && <text x={116} y={92}>yours</text>}
    </svg>
  );
}
