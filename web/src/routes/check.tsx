import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Sheet } from "@/components/sheet";
import { Branch, happen } from "@/components/landing/squares/branch";
import { SiteBar } from "@/components/site-bar";
import { SiteFoot } from "@/components/site-foot";
import { EXAMPLE } from "@/lib/check-example";
import type { Mark } from "@/lib/proofread";
import type { Checked } from "@/lib/proofread.server";
import { page } from "@/lib/seo";

export const Route = createFileRoute("/check")({
  head: () => page({
    path: "/check",
    title: "Check what an AI told you about a GitHub repo | IntelliRAG",
    description: "Paste an answer from ChatGPT, Claude or any assistant. Every file, function, flag and command it names is looked up in the repository as it is today, and marked with the line or crossed out. No AI does the marking.",
  }),
  component: Check,
});

type State = { status: "example" } | { status: "reading"; repo: string; answer: string } | { status: "failed"; message: string } | { status: "done"; answer: string; result: Checked };

/** What to send back, so the assistant can fix its own answer. */
function correction({ repo, commit, marks }: Checked): string {
  const line = (m: Mark) => m.verdict === "missing" ? `- ${m.text}: nowhere in the repo${m.closest ? ` (closest: ${m.closest})` : ""}` : m.verdict === "elsewhere" ? `- ${m.text}: it's in ${m.place.path}${m.place.line ? `:${m.place.line}` : ""}, not ${m.said}` : null;
  return `I checked your answer against ${repo}${commit ? ` at ${commit.slice(0, 7)}` : ""}. These don't match:\n\n${marks.map(line).filter(Boolean).join("\n")}\n\nLook at the current code and correct your answer. Say so if you can't open it.`;
}

function Check() {
  const [repo, setRepo] = useState(""), [answer, setAnswer] = useState(""), [state, setState] = useState<State>({ status: "example" }), [copied, setCopied] = useState(false);
  const sheet = useRef<HTMLDivElement>(null), ticket = useRef(0);
  useEffect(() => { const from = new URL(window.location.href).searchParams.get("repo")?.slice(0, 200); if (from) setRepo(from); }, []);

  async function mark(e: FormEvent) {
    e.preventDefault();
    const mine = ++ticket.current, text = answer.replace(/\r\n?/g, "\n"), done = (s: State) => { if (ticket.current === mine) setState(s); };
    setState({ status: "reading", repo, answer: text });
    if (window.innerWidth < 1000) sheet.current?.scrollIntoView({ block: "start", behavior: "smooth" });
    try {
      const res = await fetch("/api/check", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ repo, answer: text }), signal: AbortSignal.timeout(45_000) });
      const body = (await res.json().catch(() => ({ error: "The checker didn't answer. Try again." }))) as Checked & { error?: string };
      if (ticket.current === mine) happen(res.ok && body.marks.every((m) => m.verdict !== "missing" && m.verdict !== "elsewhere") ? "pass" : "error");
      done(res.ok ? { status: "done", answer: text, result: body } : { status: "failed", message: body.error ?? "Something went wrong." });
    } catch (e) { done({ status: "failed", message: e instanceof Error && e.name === "TimeoutError" ? "The checker took too long. Try again in a minute." : "Couldn't reach the checker. Are you online?" }); }
  }
  const shown = state.status === "done" ? state.result : EXAMPLE, wrong = shown.marks.some((m) => m.verdict === "missing" || m.verdict === "elsewhere");
  const copy = async () => { try { await navigator.clipboard.writeText(correction(shown)); setCopied(true); window.setTimeout(() => setCopied(false), 1600); } catch { setCopied(false); } };

  return (
    <div className="pg">
      <Branch tale="check" />
      <SiteBar at="check" action={<a className="bar-go" href="/ask">Ask a repo</a>} />
      <main className="pg-in check">
        <div className="check-side">
          <h1>It sounded sure. <span>Check it.</span></h1>
          <p>Paste what ChatGPT or Claude told you about a repo. Every file, function and command it names gets looked up in the code as it is today.</p>
          <form onSubmit={mark}>
            <label>Which repo?<input value={repo} onChange={(e) => setRepo(e.target.value)} required placeholder="owner/name or a GitHub link" autoComplete="off" spellCheck={false} /></label>
            <label>What did it say?<textarea data-stage value={answer} onChange={(e) => setAnswer(e.target.value)} required maxLength={30_000} rows={7} placeholder="Paste the whole answer, with its `code` marks" spellCheck={false} /></label>
            <button type="submit" className="pg-go" disabled={state.status === "reading"}>{state.status === "reading" ? "Reading the repo…" : "Mark it"}</button>
          </form>
          <small>No AI does the marking, so it can't be talked round. <a href="https://github.com/charan-rathore/IntelliRAG/tree/main/crates/proofread#how-often-its-wrong">How often it's wrong</a></small>
        </div>
        <div ref={sheet} className="check-main" aria-live="polite" aria-busy={state.status === "reading"}>
          {state.status === "failed" && <p role="alert" className="find-bad">{state.message}</p>}
          {state.status === "reading" ? <Sheet answer={state.answer} marks={[]} repo={state.repo} commit={null} by="The answer you pasted" wait /> : <>
            <Sheet key={state.status} answer={state.status === "done" ? state.answer : EXAMPLE.answer} marks={shown.marks} repo={shown.repo} commit={shown.commit} by={state.status === "done" ? undefined : "Written from memory by Claude Opus 5.6"}>
              {wrong && <button type="button" className="pg-line" onClick={() => void copy()}>{copied ? "Copied" : "Copy the corrections to send back"}</button>}
            </Sheet>
          </>}
        </div>
      </main>
      <SiteFoot />
    </div>
  );
}
