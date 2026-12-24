import { useEffect, useRef, type ReactNode } from "react";

/** Runs a block's CSS animations only while it can be seen (landing.css, [data-live]). */
export function Live({ className, children }: { className: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current!;
    const io = new IntersectionObserver(([e]) => el.toggleAttribute("data-live", !!e?.isIntersecting), { threshold: 0.25 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return <div ref={ref} className={className}>{children}</div>;
}

/** A page drawn as lines of text. `hit` is the line that answers. */
function Sheet({ name, lines, hit, i }: { name: string; lines: number[]; hit: number; i: number }) {
  return (
    <div className="bx-sheet" style={{ ["--i" as string]: i }}>
      <p>{name}</p>
      {lines.map((w, k) => <i key={k} className={k === hit ? "is-hit" : ""} style={{ width: `${w}%` }} />)}
    </div>
  );
}

/** What you get, in pictures. Each card is one promise and one small moving example of it. */
export function Bento() {
  return (
    <section className="lp-section" aria-labelledby="lp-what">
      <div className="lp-head">
        <h2 id="lp-what" className="lp-h2">Answers you don't have to <em>double-check.</em></h2>
      </div>
      <div className="bx">
        <Live className="bx-card bx-wide">
          <div className="bx-art bx-sheets" aria-hidden="true">
            <Sheet i={0} name="readme.md" lines={[62, 88, 74, 92, 58, 80, 86, 40]} hit={3} />
            <Sheet i={1} name="tmpdir.py" lines={[48, 80, 92, 66, 84, 76, 90, 54]} hit={5} />
            <Sheet i={2} name="CHANGELOG.md" lines={[56, 70, 88, 60, 92, 82, 64, 78]} hit={2} />
          </div>
          <h3>Every answer shows its line</h3>
          <p>Click the answer, land on the exact sentence. Works on docs, code and issues.</p>
        </Live>
        <Live className="bx-card bx-no">
          <div className="bx-art" aria-hidden="true"><span className="bx-big">No.</span></div>
          <h3>Or a straight no</h3>
          <p>If the document doesn't cover it, you hear that. Not a confident guess.</p>
        </Live>
        <Live className="bx-card">
          <div className="bx-art bx-chat" aria-hidden="true">
            <span>Can I cancel a task?</span>
            <b>Yes, pass an AbortSignal.</b>
            <span>Even while it's running?</span>
            <b>Only if your code listens for it.</b>
          </div>
          <h3>Follow up like a person</h3>
          <p>It remembers what you were talking about.</p>
        </Live>
        <Live className="bx-card">
          <div className="bx-art bx-down" aria-hidden="true">
            <span className="bx-model"><i />AI model</span>
            <div><i style={{ width: "86%" }} /><i style={{ width: "64%" }} /></div>
          </div>
          <h3>Still works when the AI doesn't</h3>
          <p>If the model is down, you get the lines themselves.</p>
        </Live>
        <Live className="bx-card">
          <div className="bx-art bx-rate" aria-hidden="true">
            {[34, 48, 62, 78, 92].map((h, i) => <i key={i} style={{ height: `${h}%`, ["--i" as string]: i }} />)}
          </div>
          <h3>Tell it what was right</h3>
          <p>Mark a good answer and the next similar question finds it.</p>
        </Live>
      </div>
    </section>
  );
}

const WORKS = [
  ["claude", "Claude Code"], ["modelcontextprotocol", "Any MCP client"], ["github", "GitHub"], ["openrouter", "OpenRouter"],
  ["gemini", "Gemini"], ["ollama", "Ollama"], ["postgresql", "Postgres"],
] as const;
export function WorksWith() {
  return (
    <div className="ww">
      <p>Plugs into what you already use</p>
      <div className="ww-run"><div>{[0, 1].map((copy) => <ul key={copy} aria-hidden={copy === 1 || undefined}>
        {WORKS.map(([id, name]) => <li key={id}><img src={`/logos/${id}.svg`} alt="" width={22} height={22} data-ink={/github|modelcontext|ollama|postgres/.test(id) || undefined} />{name}</li>)}
      </ul>)}</div></div>
    </div>
  );
}
