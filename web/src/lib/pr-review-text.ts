/** A review as an agent reads it: what was found, and what wasn't looked at. Used by the server on your machine and the one at /mcp. */
import type { Neighbours } from "./pr-review";
import { questions, type Review } from "./pr-review-run";

export const LIMITS = "Found by name, so a function called through a string or a re-export can be missed.";
export function around(a: Neighbours): string[] {
  return [
    ...a.left.map((l) => `LEFT BEHIND: ${l.name}() ${l.how === "gone" ? "is gone" : `changed from ${l.was} to ${l.now}`}, and ${l.count} ${l.count === 1 ? "call" : "calls"} outside the change still ${l.count === 1 ? "uses" : "use"} it:\n${l.places.map((p) => `  ${p.path}:${p.line}  ${p.text}`).join("\n")}${l.count > l.places.length ? `\n  and ${l.count - l.places.length} more` : ""}`),
    ...a.twins.map((t) => `ALREADY HERE: ${t.path} adds ${t.name}(), and ${t.place.path}:${t.place.line} has one. Read it, and use it if it does the same job.`),
  ];
}

export function reviewText(r: Review, why = ""): { text: string; ask: string[] } {
  const near = r.around, ask = questions(r), l = r.lines;
  const text = [
    `${r.title} (${r.repo}#${r.number}, ${r.state})`, `${r.files} files. Lines changed: ${l.code} code, ${l.tests} tests, ${l.docs} docs, ${l.made} written by a tool.`,
    r.earlier === null ? "Earlier attempts: GitHub wouldn't search just now, so unknown." : r.earlier.length ? `Earlier attempts: ${r.earlier.map((e) => `#${e.number} for #${e.issue} (${e.state})`).join(", ")}. Read why those stopped first.` : r.issues.length ? `Earlier attempts: none by anyone else for ${r.issues.map((i) => `#${i}`).join(", ")}.` : "Earlier attempts: it names no issue it closes.",
    ...(near ? around(near).length ? around(near) : ["Rest of the repository: nothing calls what it removed or changed, and nothing it adds shares a name with what's there."] : [`Rest of the repository: not read, because ${why}. Don't say it's fine.`]),
    r.first.length ? `Read first: ${r.first.slice(0, 3).map((f) => `${f.path} (${f.fixes} of its last ${f.changes} changes were fixes)`).join(", ")}` : "",
    ask.length ? `Questions for the author:\n${ask.map((q) => `- ${q}`).join("\n")}` : "",
    r.unread ? `GitHub didn't show the changes in ${r.unread} files, so they weren't checked.` : "",
  ].filter(Boolean).join("\n\n");
  return { text, ask };
}
