import { createFileRoute } from "@tanstack/react-router";
import { Practice } from "@/components/practice";
import { SiteBar } from "@/components/site-bar";
import { SiteFoot } from "@/components/site-foot";
import { page } from "@/lib/seo";

export const Route = createFileRoute("/practice")({
  head: () => page({
    path: "/practice",
    title: "Practise on real open source bugs: find the broken line | IntelliRAG",
    description: "Twelve real bugs from pytest, Vite, ripgrep, Click, Cobra and more, shown the day before they were fixed. Find the line yourself, take a hint if you need one, then see the real fix and its test. Free, no sign-in.",
  }),
  component: Page,
});

function Page() {
  return (
    <div className="pg">
      <SiteBar at="practice" action={<a className="bar-go" href="/issues">Find an issue</a>} />
      <main className="pg-in">
        <header className="prac-head">
          <h1>Find the broken line.</h1>
          <p>Real bugs from tools people use every day, shown the day before someone fixed them. Reading code like this is most of what a contributor does, and it's the part you can practise tonight.</p>
        </header>
        <Practice />
      </main>
      <SiteFoot />
    </div>
  );
}
