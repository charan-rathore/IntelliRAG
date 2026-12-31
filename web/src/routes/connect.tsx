import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import { JevKey } from "@/components/jev-key";
import { Branch } from "@/components/landing/squares/branch";
import { SiteBar } from "@/components/site-bar";
import { SiteFoot } from "@/components/site-foot";
import { page } from "@/lib/seo";

export const Route = createFileRoute("/connect")({
  head: () => page({
    path: "/connect",
    title: "Add IntelliRAG to ChatGPT, Claude, Cursor or VS Code",
    description: "One link and no sign-in. Your AI can then find issues that are really free, quote a repo's docs, and see what a pull request missed.",
  }),
  component: Connect,
});

const LINK = "https://tryintellirag.vercel.app/mcp", LOCAL = "npx -y github:charan-rathore/IntelliRAG";
const b64 = (o: object) => btoa(JSON.stringify(o));
type Way = { id: string; name: string; steps: Array<ReactNode>; copy?: { text: string; label: string }; go?: { href: string; label: string }; note?: ReactNode };
/** Checked against each app's own help on 31 December 2026. */
const WAYS: Way[] = [
  { id: "chatgpt", name: "ChatGPT", copy: { text: LINK, label: "Copy the link" }, go: { href: "https://chatgpt.com/plugins", label: "Open ChatGPT's plugins" },
    steps: ["Press + and choose Add custom MCP server.", "Paste the link and pick No authentication.", "Create it, then type @ in a chat and choose IntelliRAG."], note: "On the web only. Some plans and workspaces don't show this option yet." },
  { id: "claude", name: "Claude", copy: { text: LINK, label: "Copy the link" }, go: { href: "https://claude.ai/customize/connectors", label: "Open Claude's connectors" },
    steps: ["Press Add, then Add custom connector.", "Paste the link. There's no sign-in.", "In a chat, switch IntelliRAG on under +."], note: "Works on the free plan too, which allows one of these." },
  { id: "claude-code", name: "Claude Code", copy: { text: `claude mcp add intellirag -- ${LOCAL}`, label: "Copy the command" },
    steps: ["Paste it in a terminal, inside your project.", "Before you open a pull request, say “check my changes with intellirag”."], note: "This one runs on your machine, so it can also check a change before you push it." },
  { id: "cursor", name: "Cursor", go: { href: `cursor://anysphere.cursor-deeplink/mcp/install?name=intellirag&config=${encodeURIComponent(b64({ command: "npx", args: ["-y", "github:charan-rathore/IntelliRAG"] }))}`, label: "Add to Cursor" },
    steps: ["Cursor opens and asks. Press Install.", "Ask it to check your changes before you push."], copy: { text: JSON.stringify({ mcpServers: { intellirag: { command: "npx", args: ["-y", "github:charan-rathore/IntelliRAG"] } } }, null, 2), label: "Copy the config" }, note: <>By hand, the config goes in <code>.cursor/mcp.json</code>.</> },
  { id: "vscode", name: "VS Code", go: { href: `vscode:mcp/install?${encodeURIComponent(JSON.stringify({ name: "intellirag", command: "npx", args: ["-y", "github:charan-rathore/IntelliRAG"] }))}`, label: "Add to VS Code" },
    steps: ["VS Code opens and asks. Press Install.", "In Copilot's agent mode, ask it to check your changes."], copy: { text: JSON.stringify({ servers: { intellirag: { command: "npx", args: ["-y", "github:charan-rathore/IntelliRAG"] } } }, null, 2), label: "Copy the config" }, note: <>By hand, the config goes in <code>.vscode/mcp.json</code>.</> },
  { id: "codex", name: "Codex", copy: { text: `codex mcp add intellirag -- ${LOCAL}`, label: "Copy the command" }, steps: ["Paste it in a terminal.", "Before you open a pull request, say “check my changes with intellirag”."] },
  { id: "gemini", name: "Gemini CLI", copy: { text: `gemini mcp add intellirag ${LOCAL}`, label: "Copy the command" }, steps: ["Paste it in a terminal, inside your project.", "Ask it to find you a free issue."] },
  { id: "other", name: "Anything else", copy: { text: LINK, label: "Copy the link" }, steps: ["If it takes a remote MCP server, give it the link. No key, no sign-in.", <>If it runs one on your machine, the command is <code>{LOCAL}</code>.</>] },
];
const TRY = ["Find me a free issue in pandas. I like typing and docs.", "How do I run the tests in sharkdp/bat?", "What did this pull request miss? (paste its link)", "Which pull requests in my project need me?"];

function Copy({ text, label, main }: { text: string; label: string; main?: boolean }) {
  const [done, set] = useState(false);
  const copy = async () => { try { await navigator.clipboard.writeText(text); set(true); window.setTimeout(() => set(false), 1600); } catch { set(false); } };
  return <button type="button" className={main ? "pg-go" : "pg-line"} onClick={() => void copy()} aria-live="polite">{done ? "Copied" : label}</button>;
}

function Connect() {
  const [on, setOn] = useState(WAYS[0]!.id), way = WAYS.find((w) => w.id === on)!;
  useEffect(() => { const asked = window.location.hash.slice(1); if (WAYS.some((w) => w.id === asked)) setOn(asked); }, []);
  const pick = (id: string) => { setOn(id); try { window.history.replaceState(window.history.state, "", `#${id}`); } catch { /* it still shows */ } };
  return (
    <div className="pg">
      <Branch tale="review" />
      <SiteBar at="connect" />
      <main className="pg-in">
        <header className="pg-head"><div><h1>Use it from the AI<br />you already have.</h1><p>One link, no sign-in, nothing to install for ChatGPT and Claude.</p></div></header>
        <section className="conn" aria-labelledby="conn-h">
          <h2 id="conn-h">Which one do you use?</h2>
          <div className="conn-pick" role="tablist" aria-label="Your app">{WAYS.map((w) => <button key={w.id} type="button" role="tab" id={`t-${w.id}`} aria-selected={w.id === on} aria-controls="conn-how" onClick={() => pick(w.id)}>{w.name}</button>)}</div>
          <div className="conn-how" id="conn-how" role="tabpanel" aria-labelledby={`t-${way.id}`} key={way.id}>
            {way.copy && <pre tabIndex={0}><code>{way.copy.text}</code></pre>}
            <div className="conn-do">
              {way.go && !way.go.href.startsWith("https:") && <a className="pg-go" href={way.go.href}>{way.go.label}</a>}
              {way.copy && <Copy key={way.id} text={way.copy.text} label={way.copy.label} main={!way.go || way.go.href.startsWith("https:")} />}
              {way.go?.href.startsWith("https:") && <a className="pg-line" href={way.go.href} target="_blank" rel="noreferrer">{way.go.label}</a>}
            </div>
            <ol>{way.steps.map((s, i) => <li key={i}><b>{i + 1}</b><span>{s}</span></li>)}</ol>
            {way.note && <p>{way.note}</p>}
          </div>
        </section>
        <section className="conn conn-two" aria-label="After that">
          <div><h2>Then say</h2><ul className="conn-say">{TRY.map((t) => <li key={t}>{t}</li>)}</ul></div>
          <div><h2>It reads, and that's all</h2><p>It has no access to your GitHub, so it can't open, comment on or change anything. The link reads public projects only. The version on your machine reads the folder you start it in and sends your code nowhere, unless you give it a Jev key for a second look.</p><p><a href="/safety">Who sees what</a></p></div>
        </section>
        <section className="conn" id="jev" aria-labelledby="jev-h">
          <h2 id="jev-h">Want a second opinion on which issue suits you?</h2>
          <div className="conn-two conn-in">
            <div><p>Add a Jev key. It's a small decision model: it writes nothing, and only says how likely something is. It reads the closest free issues beside what you've done and what you like, and says which one looks clear, near to you, and small enough.</p><p>You don't need one. Without it the order comes from our own rules.</p><p>Get a key at <a href="https://console.typesafe.ai" target="_blank" rel="noreferrer">console.typesafe.ai</a>, the maker's own site.</p></div>
            <div><JevKey /><p>In a terminal, set it once and the server on your machine uses it too:</p><pre tabIndex={0}><code>{`claude mcp add intellirag -e JEV_API_KEY=your-key -- ${LOCAL}`}</code></pre></div>
          </div>
        </section>
      </main>
      <SiteFoot />
    </div>
  );
}
