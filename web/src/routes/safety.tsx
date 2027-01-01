import { createFileRoute } from "@tanstack/react-router";
import { Branch } from "@/components/landing/squares/branch";
import { SiteBar } from "@/components/site-bar";
import { SiteFoot } from "@/components/site-foot";
import { page } from "@/lib/seo";

export const Route = createFileRoute("/safety")({
  head: () => page({
    path: "/safety",
    title: "What IntelliRAG sees, keeps and can't do",
    description: "No account, no access to your GitHub, nothing you type is kept. Who sees what on each page, and how to check it yourself.",
  }),
  component: Safety,
});

const SRC = "https://github.com/charan-rathore/IntelliRAG/blob/main";
/** Each row says where to check it. Change a row only with the code it's about. */
const SEES: Array<{ when: string; sees: string; check: string; file: string }> = [
  { when: "Ask a repo a question", sees: "Not us. Your browser reads the docs from GitHub and finds the line itself. If the docs don't say, it may look for a few of your words in the project's issues, on GitHub.", check: "ask-repo.ts", file: "web/src/lib/ask-repo.ts" },
  { when: "Press “search the web” after a no", sees: "Our server, then the search company. It's never sent unless you press it.", check: "route.server.ts", file: "web/src/lib/web-search/route.server.ts" },
  { when: "Try the lab", sees: "Our server, while it answers. The question isn't kept.", check: "query.server.ts", file: "web/src/lib/rag/query.server.ts" },
  { when: "Look for an issue", sees: "Our server gets the project, and your GitHub name and interests if you typed them. It reads what's already public.", check: "issue-scout.server.ts", file: "web/src/lib/rag/issue-scout.server.ts" },
  { when: "Check a pull request", sees: "Your browser reads it from GitHub. Our server gets the project, the names of the files and functions that changed and what they take, not the change itself.", check: "review.tsx", file: "web/src/routes/review.tsx" },
  { when: "Explain your change, or keep a list", sees: "Nobody. It stays in this browser until you clear it.", check: "say-first.tsx", file: "web/src/components/say-first.tsx" },
  { when: "Use your own Jev key", sees: "Jev. On this site the key passes through our server with that one search, and isn't kept or logged. In your terminal or the Chrome extension it goes straight there.", check: "jev-kept.ts", file: "web/src/lib/jev-kept.ts" },
  { when: "Add it to ChatGPT or Claude", sees: "Our server gets the project and the question your AI sends, not your chat. It isn't kept.", check: "mcp.server.ts", file: "web/src/lib/mcp.server.ts" },
];

function Safety() {
  return (
    <div className="pg">
      <Branch tale="review" />
      <SiteBar at="safety" />
      <main className="pg-in">
        <header className="pg-head"><div><h1>It can read.<br />That's all it can do.</h1><p>There's no account and nothing to connect. It never asks for access to your GitHub, so it can't open, comment on or change anything there.</p></div></header>
        <section className="sees" aria-labelledby="sees-h">
          <h2 id="sees-h">Who sees what</h2>
          <table>
            <thead><tr><th scope="col">When you</th><th scope="col">Who sees it</th><th scope="col">Check it</th></tr></thead>
            <tbody>{SEES.map((r) => <tr key={r.when}><th scope="row">{r.when}</th><td>{r.sees}</td><td><a href={`${SRC}/${r.file}`} target="_blank" rel="noreferrer">{r.check}</a></td></tr>)}</tbody>
          </table>
        </section>
        <section className="how" aria-labelledby="how-h">
          <h2 id="how-h">What holds it to that</h2>
          <div>
            <p><b>Nothing you type is kept.</b> The public site has no database. We count which page was opened, without the address after the question mark. Vercel, who hosts it, keeps its usual request logs for a while.</p>
            <p><b>Public projects only.</b> Before reading anything, it checks that GitHub calls the project public. If it can't tell, it doesn't read.</p>
            <p><b>Other people's text can't run here.</b> READMEs and issues are shown as text. As a second lock, your browser is told to run only our own scripts, and to talk only to GitHub, jsDelivr and us.</p>
            <p><b>Your agent stays in its folder.</b> The MCP server reads only the folder it was started in. It never changes your files, and a pasted key is pointed at, not repeated.</p>
            <p><b>Every answer shows its line.</b> When it can't, it says no. So you can check it without trusting us.</p>
            <p><b>What we can't promise.</b> Nobody outside has audited this. It's one small open source project, so read the code, and <a href="https://github.com/charan-rathore/IntelliRAG/security/advisories/new">tell us quietly</a> if you find a hole.</p>
          </div>
        </section>
      </main>
      <SiteFoot />
    </div>
  );
}
