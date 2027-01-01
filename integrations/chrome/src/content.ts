/**
 * The half on the page. One quiet button in the corner on issues, pull requests and a project's queue, in a box of
 * its own so GitHub's styles and ours don't touch. Everything is written as text, never as markup.
 */
import { YOURS, type Queue } from "../../../web/src/lib/queue";
import { here, type Here } from "./here";
import type { Card, Reply } from "./types";

const meta = (name: string) => document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`)?.content ?? "";

const now = () => here(location.pathname, meta("octolytics-dimension-repository_public") === "true", meta("user-login"), document.querySelector<HTMLElement>(".gh-header-meta .author, [data-testid='pull-request-author'], a.author, [data-hovercard-type='user']")?.textContent?.trim() ?? "");

const STYLE = `
:host { all: initial; --bg: #fff; --fg: #1f2328; --mute: #59636e; --line: #d1d9e0; --yes: #1a7f37; --no: #cf222e; --so: #9a6700; --link: #0969da; color-scheme: light; position: fixed; right: 20px; bottom: 20px; z-index: 90; font: 14px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif; color: var(--fg); }
:host([data-dark]) { color-scheme: dark; --bg: #0d1117; --fg: #f0f6fc; --mute: #9198a1; --line: #3d444d; --yes: #3fb950; --no: #f85149; --so: #d29922; --link: #4493f8; }
button { font: inherit; color: inherit; background: none; border: 0; padding: 0; cursor: pointer; }
:focus-visible { outline: 2px solid var(--link); outline-offset: 2px; }
.open { display: flex; align-items: center; gap: 9px; height: 40px; padding: 0 15px 0 12px; border: 1px solid var(--line); border-radius: 8px; background: var(--bg); font-weight: 500; box-shadow: 0 4px 14px rgb(1 4 9 / 0.14); transition: border-color 120ms; }
.open:hover { border-color: var(--yes); }
svg { flex: none; width: 18px; height: 18px; color: var(--yes); }
.panel { width: min(400px, calc(100vw - 32px)); max-height: min(680px, calc(100vh - 100px)); overflow-y: auto; scrollbar-width: thin; overscroll-behavior: contain; border: 1px solid var(--line); border-radius: 10px; background: var(--bg); box-shadow: 0 12px 36px rgb(1 4 9 / 0.24); }
header { position: sticky; top: 0; display: flex; align-items: center; gap: 9px; padding: 12px 14px; border-bottom: 1px solid var(--line); background: var(--bg); font-weight: 600; }
header button { margin-left: auto; width: 32px; height: 32px; border-radius: 6px; color: var(--mute); font-size: 18px; } header button:hover { background: var(--line); }
section { padding: 13px 16px 14px; border-bottom: 1px solid var(--line); }
h3 { margin: 0; font-size: 12px; font-weight: 400; color: var(--mute); }
.answer { display: flex; align-items: baseline; gap: 8px; margin: 1px 0 0; font-size: 16px; font-weight: 600; overflow-wrap: anywhere; }
.answer::before { content: ""; flex: none; width: 9px; height: 9px; border-radius: 2px; background: var(--so); } [data-tone=yes] .answer::before { background: var(--yes); } [data-tone=no] .answer::before { background: var(--no); }
p { margin: 5px 0 0; font-size: 13px; color: var(--mute); overflow-wrap: anywhere; } a { color: var(--link); text-decoration: none; } a:hover { text-decoration: underline; }
footer { padding: 12px 16px; font-size: 13px; } footer a { font-weight: 500; } footer button { color: var(--mute); margin-left: 14px; text-decoration: underline; text-underline-offset: 3px; }
.wait { padding: 18px 16px; color: var(--mute); }
@media (prefers-reduced-motion: no-preference) { .panel { animation: in 180ms cubic-bezier(0.22, 1, 0.36, 1); } @keyframes in { from { opacity: 0; transform: translateY(8px); } } }
`;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = "", props: Partial<HTMLElementTagNameMap[K]> = {}): HTMLElementTagNameMap[K] => Object.assign(document.createElement(tag), text ? { textContent: text } : {}, props);
function mark(): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"); svg.setAttribute("viewBox", "0 0 18 18"); svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  for (const [k, v] of Object.entries({ d: "M6 2.500H3.500a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1H6M12 2.500h2.500a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H12M6.500 9h5", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round" })) path.setAttribute(k, v);
  svg.append(path); return svg;
}

const host = el("div"); host.id = "intellirag"; const root = host.attachShadow({ mode: "closed" });
let at: Here | null = null, opened = false; const said = new Map<string, Reply>();
const link = (text: string, href: string) => el("a", text, { href, target: href.startsWith("https://github.com/") ? "" : "_blank", rel: "noreferrer" });

function cardOf(card: Card): HTMLElement[] {
  return card.rows.map((r) => {
    const s = el("section"); s.dataset.tone = r.tone;
    s.append(el("h3", r.ask), el("div", r.answer, { className: "answer" }));
    for (const l of r.lines) { const p = el("p"); p.append(l.href ? link(l.text, l.href) : l.text); s.append(p); }
    return s;
  });
}
function draw() {
  root.replaceChildren(el("style", STYLE));
  if (!at) return host.remove();
  if (!host.isConnected) document.body.append(host);
  const mode = document.documentElement.dataset.colorMode; host.toggleAttribute("data-dark", mode === "dark" || (mode !== "light" && matchMedia("(prefers-color-scheme: dark)").matches));
  if (!opened) {
    const b = el("button", "", { className: "open", type: "button", onclick: () => { opened = true; void ask(); } }); b.append(mark(), at.label); root.append(b); return;
  }
  const reply = said.get(at.key), panel = el("div", "", { className: "panel" }), top = el("header"), shut = el("button", "\u00d7", { type: "button", onclick: () => { opened = false; draw(); } });
  shut.setAttribute("aria-label", "Close"); panel.setAttribute("role", "dialog"); panel.setAttribute("aria-label", "IntelliRAG"); panel.setAttribute("aria-live", "polite");
  top.append(mark(), reply?.ok ? reply.card.title : at.label, shut); panel.append(top);
  if (!reply) panel.append(el("div", at.ask.kind === "queue" ? "Reading the queue. Big ones take a few seconds\u2026" : "Reading the thread and the code\u2026", { className: "wait" }));
  else if (!reply.ok) { panel.append(el("div", reply.why, { className: "wait" })); const f = el("footer"); if (reply.settings) f.append(el("button", "Add a token", { type: "button", onclick: () => void chrome.runtime.sendMessage({ kind: "settings" }) })); f.append(el("button", "Try again", { type: "button", onclick: () => { said.delete(at!.key); void ask(); } })); panel.append(f); }
  else {
    panel.append(...cardOf(reply.card)); const f = el("footer");
    if (!reply.card.rows.length) panel.append(el("div", "Nothing here needs you right now.", { className: "wait" }));
    // GitHub works out conflicts only once somebody asks, so its first "still checking" isn't worth keeping.
    if (/still checking/.test(reply.card.rows[0]?.answer ?? "")) f.append(el("button", "Ask again", { type: "button", onclick: () => { said.delete(at!.key); void ask(); } }));
    if (reply.card.more) f.append(link(reply.card.more.text, reply.card.more.href)); panel.append(f);
  }
  root.append(panel); shut.focus({ preventScroll: true });
}
async function ask() {
  const mine = at!; draw();
  if (said.has(mine.key)) return;
  const reply = (await chrome.runtime.sendMessage(mine.ask).catch(() => null)) as Reply | null;
  said.set(mine.key, reply ?? { ok: false, why: "The extension was updated. Reload the page and try again." });
  if (reply?.ok && reply.queue) flag(reply.queue);
  if (at?.key === mine.key && opened) draw();
}

const SHORT: Record<string, string> = { merge: "approved, waiting", same: "racing", done: "issue closed", answered: "they answered", unread: "no reply yet" };
/** The same words beside each title in the list, so the page itself is sorted. */
function flag(q: Queue) {
  for (const r of q.rows) if (YOURS.includes(r.pile)) {
    const a = [...document.querySelectorAll<HTMLAnchorElement>(`a[href$="/pull/${r.number}"]`)].find((x) => x.textContent?.trim());
    if (!a || a.parentElement?.querySelector("[data-intellirag]")) continue;
    const chip = el("span", SHORT[r.pile], { title: r.why }); chip.dataset.intellirag = "";
    chip.style.cssText = "margin-left:8px;padding:1px 7px;border:1px solid var(--borderColor-success-emphasis,#238636);border-radius:6px;font-size:12px;font-weight:500;color:var(--fgColor-success,#3fb950);white-space:nowrap;vertical-align:2px";
    a.after(chip);
  }
}

/** GitHub changes pages without loading them, and tells nobody outside. */
function look() {
  const was = at?.key; at = now();
  if (at?.key === was && host.isConnected === Boolean(at)) return;
  if (at?.key !== was) opened = false;
  draw();
}
if (typeof chrome !== "undefined" && chrome.runtime?.id) { look(); setInterval(look, 1200); document.addEventListener("turbo:load", look); }
