import { STAGES, useKept, type Kept } from "@/components/kept-issues";
import type { SitePage } from "@/components/site-bar";

/** What to do next at each stage, where that is, and what to press when it's done. */
export function nextFor(k: Kept): { say: string; go: string; href: string; done: string; at: SitePage } {
  const repo = encodeURIComponent(k.repo), name = k.repo.split("/")[1]!;
  return [
    { say: `Get ${name} running and see the bug yourself`, go: "Show me how", href: `/first-contribution?repo=${repo}#set-it-up`, done: "I can see it", at: "first" as const },
    { say: "Write a test that fails, then the smallest fix", go: `Ask ${name}`, href: `/ask?repo=${repo}`, done: "It's fixed", at: "ask" as const },
    { say: "Check it before a maintainer does", go: "Check my fix", href: "/review", done: "I opened it", at: "review" as const },
    { say: "Answer the review when it comes", go: "See whose turn it is", href: "/review", done: "It's merged", at: "review" as const },
  ][k.stage]!;
}

/** The one thing to do next, under the bar on every page, once somebody has picked an issue. */
export function Going({ at }: { at: SitePage }) {
  const { kept, move } = useKept(), k = kept.find((x) => x.stage < STAGES.length - 1);
  if (!k) return null;
  const next = nextFor(k), here = next.at === at;
  return (
    <aside className="going" aria-label="Your next step">
      <span className="going-at" aria-hidden="true">{STAGES.map((s, i) => <i key={s} data-on={i <= k.stage || undefined} data-now={i === k.stage + 1 || undefined} />)}</span>
      <p><a href={`https://github.com/${k.repo}/issues/${k.number}`} target="_blank" rel="noreferrer">{k.repo.split("/")[1]} #{k.number}</a><b>{next.say}</b></p>
      <div>{!here && <a className="pg-go" href={next.href}>{next.go}</a>}<button type="button" className="pg-line" onClick={() => move(k, k.stage + 1)}>{next.done}</button></div>
    </aside>
  );
}
