import { useCallback, useEffect, useRef, useState } from "react";
import { AGREEMENT, PAPER_RUNS } from "./paper-data";
import { PaperScene, READ_SECONDS, type PaperAnswer, type PaperStage } from "./paper-scene";

const HOLD_MS = 5200, TYPE_MS = 46;

/**
 * One screen that explains the product to someone who has never heard of it:
 * a question anyone might ask, a page anyone has signed, and the line that
 * settles it. It plays three questions on its own until the visitor types;
 * from then on it's theirs, and it really answers (lib/landing-ask.ts).
 */
export function Hero() {
  const [i, setI] = useState(0);
  const [answer, setAnswer] = useState<PaperAnswer>(PAPER_RUNS[0]!);
  const [stage, setStage] = useState<PaperStage>("found");
  const [typed, setTyped] = useState<string>(PAPER_RUNS[0]!.question);
  const [value, setValue] = useState("");
  const [playing, setPlaying] = useState(false);
  /** Once a visitor touches the box, the replay never takes it back. */
  const theirs = useRef(false);
  const takeOver = useCallback(() => { theirs.current = true; setPlaying(false); }, []);

  // Autoplay starts once, only when it can be seen and motion is welcome.
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = window.setTimeout(() => { if (theirs.current) return; setTyped(""); setStage("idle"); setPlaying(true); }, 1400);
    return () => window.clearTimeout(id);
  }, []);

  useEffect(() => {
    if (stage === "reading") {
      const id = window.setTimeout(() => setStage("found"), READ_SECONDS * 1000 + 120);
      return () => window.clearTimeout(id);
    }
    if (!playing) return;
    const q = PAPER_RUNS[i]!.question;
    const next = () => {
      if (document.hidden) return;
      if (stage === "found") { setI((n) => (n + 1) % PAPER_RUNS.length); setTyped(""); setStage("idle"); }
      else if (typed.length < q.length) setTyped(q.slice(0, typed.length + 1));
      else { setAnswer(PAPER_RUNS[i]!); setStage("reading"); }
    };
    const id = window.setInterval(next, stage === "found" ? HOLD_MS : typed.length < q.length ? TYPE_MS : 380);
    return () => window.clearInterval(id);
  }, [playing, stage, typed, i]);

  const ask = useCallback(async (question: string) => {
    const q = question.trim();
    if (!q) return;
    takeOver();
    setValue(q);
    const preset = PAPER_RUNS.find((r) => r.question === q);
    if (preset) setAnswer(preset);
    else {
      const { askDocument } = await import("@/lib/landing-ask");
      const r = askDocument(AGREEMENT, q);
      setAnswer({ ...r, question: q, verdict: r.outcome === "refused" ? "It doesn't say." : r.quotes.length === 1 ? r.quotes[0]! : "Found it. Two lines." });
    }
    setStage(window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "found" : "reading");
  }, [takeOver]);

  return (
    <section className="lp-hero" aria-labelledby="lp-title">
      <div className="lp-hero-copy">
        <h1 id="lp-title" className="lp-h1">Ask your documents. See the line that proves it.</h1>
        <p className="lp-lede">
          IntelliRAG reads contracts, manuals and code for you, then highlights the sentence behind every answer. If it
          isn't in there, it says so.
        </p>
        <form className="hx" onSubmit={(e) => { e.preventDefault(); void ask(value || PAPER_RUNS[i]!.question); }}>
          <label htmlFor="hx-q">Try it. Ask this rental agreement anything.</label>
          <div className="hx-row">
            <input
              id="hx-q"
              autoComplete="off"
              value={value}
              placeholder={typed || " "}
              onFocus={takeOver}
              onChange={(e) => setValue(e.target.value)}
            />
            <button type="submit">Ask</button>
          </div>
          <div className="hx-tries">
            {PAPER_RUNS.map((r) => (
              <button key={r.question} type="button" onClick={() => void ask(r.question)}>{r.question}</button>
            ))}
          </div>
        </form>
        <p className="lp-hero-links">
          <a href="#code">See it on code</a>
          <a href="/lab">Open the lab</a>
        </p>
      </div>
      <PaperScene stage={stage} answer={answer} />
    </section>
  );
}
