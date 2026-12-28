/**
 * Enough of git to practise on: one repo, three files, a fork's `origin` and
 * the project's `main` moving under you. Pure, so every lesson is a test.
 * It says what git says in spirit, shorter.
 */
export type Commit = { id: string; from: string | null; also?: string; msg: string; by: "you" | "them" | "git"; files: string[] };
export type FileState = "same" | "changed" | "staged";
export type Repo = {
  commits: Record<string, Commit>; order: string[]; branches: Record<string, string>; remote: Record<string, string>; /** What the project's server has, seen only after a fetch. */ server: string;
  head: string; tags: Record<string, string>; files: Record<string, FileState>; stash: string[] | null; made: number;
};
export type Said = { repo: Repo; out: string; bad?: boolean };

const IDS = "a1c9 7f02 c3d8 e5b1 19fa b7e4 4d60 f2a7 830c 6e9d d14b 5ac3 92e8 0b7f ce51 38d2 a6f4 71b9 fd06 2c8e".split(" ");
export function start(msgs: string[] = ["First commit", "Add the reader", "Release 1.0"]): Repo {
  const r: Repo = { commits: {}, order: [], branches: {}, remote: {}, server: "", head: "main", tags: {}, files: { "reader.py": "same", "test_reader.py": "same", "notes.txt": "same" }, stash: null, made: 0 };
  let at: string | null = null; for (const m of msgs) at = add(r, { from: at, msg: m, by: "them", files: [] });
  r.branches.main = r.remote.main = r.server = at!; return r;
}
function add(r: Repo, c: Omit<Commit, "id">): string { const id = IDS[r.made] ?? `c${r.made}`; r.made++; r.commits[id] = { ...c, id }; r.order.push(id); return id; }
/** Somebody else's work lands on the project's main. */
export function theyMerge(repo: Repo, msg: string): Repo { const r = structuredClone(repo); r.server = add(r, { from: r.server, msg, by: "them", files: [] }); return r; }
export const edit = (repo: Repo, ...files: string[]): Repo => ({ ...repo, files: { ...repo.files, ...Object.fromEntries(files.map((f) => [f, "changed" as const])) } });

export const tip = (r: Repo) => r.branches[r.head]!;
export const line = (r: Repo, id: string | null | undefined): string[] => { const out: string[] = [], todo = [id]; while (todo.length) { const at = todo.shift(); if (!at || out.includes(at)) continue; out.push(at); todo.push(r.commits[at]!.from, r.commits[at]!.also); } return out; };
const holds = (r: Repo, id: string, old: string) => line(r, id).includes(old);
/** A name for a commit: a branch, origin/main, a tag, HEAD, HEAD~2 or the start of an id. */
function find(r: Repo, name: string): string | null {
  const m = /^(.+?)(?:~(\d*)|\^)$/.exec(name);
  if (m) { let at = find(r, m[1]!); for (let i = m[2] === undefined || m[2] === "" ? 1 : Number(m[2]); at && i; i--) at = r.commits[at]!.from; return at; }
  if (name === "HEAD") return tip(r);
  if (name.startsWith("origin/")) return r.remote[name.slice(7)] ?? null;
  return r.branches[name] ?? r.tags[name] ?? (name.length > 2 ? Object.keys(r.commits).find((id) => id.startsWith(name)) ?? null : null);
}
const words = (t: string) => [...t.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map((m) => m[1] ?? m[2] ?? m[3]!);
const s = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

export function run(repo: Repo, typed: string): Said {
  const r = structuredClone(repo), [git, cmd, ...rest] = words(typed.trim()), no = (out: string): Said => ({ repo, out, bad: true }), ok = (out: string): Said => ({ repo: r, out });
  if (git !== "git") return no("Every command here starts with git. Try: git status");
  const flags = rest.filter((a) => a.startsWith("-")), args = rest.filter((a) => !a.startsWith("-")), has = (...f: string[]) => flags.some((x) => f.includes(x));
  const staged = () => Object.keys(r.files).filter((f) => r.files[f] === "staged"), changed = () => Object.keys(r.files).filter((f) => r.files[f] === "changed"), dirty = () => staged().length + changed().length;
  const strange = (...known: string[]) => { const f = flags.find((x) => !known.includes(x)); return f ? no(`This practice repo doesn't know ${cmd} ${f}. The real git might.`) : null; };
  const messageOf = () => { const i = rest.findIndex((a) => a === "-m" || a === "-am"); return i < 0 ? null : rest[i + 1] ?? ""; };
  switch (cmd) {
    case "status": return ok([`On branch ${r.head}`, staged().length ? `Will be in your next commit: ${staged().join(", ")}` : "", changed().length ? `Changed, not picked yet: ${changed().join(", ")}` : "", dirty() ? "" : "Nothing to commit."].filter(Boolean).join("\n"));
    case "add": {
      if (!args.length && !has("-A", "--all")) return no("Which file? Try: git add reader.py");
      const all = has("-A", "--all") || args.includes("."), wrong = args.find((a) => a !== "." && !(a in r.files));
      if (wrong) return no(`There's no file called ${wrong}.`);
      const took = Object.keys(r.files).filter((f) => r.files[f] === "changed" && (all || args.includes(f))); for (const f of took) r.files[f] = "staged";
      return ok(took.length ? `Picked ${took.join(", ")} for the next commit.` : "Nothing new to pick.");
    }
    case "commit": {
      const odd = strange("-m", "-am", "--amend", "--no-edit", "-a"); if (odd) return odd;
      if (has("-am", "-a")) for (const f of changed()) r.files[f] = "staged";
      const msg = messageOf(), amend = has("--amend");
      if (!amend && msg === null) return no('Say what you did: git commit -m "your message"');
      if (!amend && !staged().length) return no(changed().length ? "Nothing is picked yet. Use git add first." : "Nothing to commit.");
      if (msg === "") return no("The message is empty.");
      const old = r.commits[tip(r)]!, files = amend ? [...new Set([...old.files, ...staged()])] : staged();
      if (amend && old.by !== "you") return no("That commit is somebody else's. Amend is for your own last commit.");
      r.branches[r.head] = add(r, { from: amend ? old.from : old.id, msg: msg ?? old.msg, by: "you", files }); for (const f of staged()) r.files[f] = "same";
      return ok(amend ? `Replaced ${old.id} with ${tip(r)}. It's a new commit, so a branch you've already pushed needs a force push.` : `[${r.head} ${tip(r)}] ${msg}\n${s(files.length, "file")} changed`);
    }
    case "switch": case "checkout": {
      if (cmd === "checkout" && rest.includes("--")) return no("Use git restore for files. It's the newer, clearer name.");
      const make = has("-c", "-b"), [name, from] = args; if (!name) return no("Which branch? Try: git switch -c fix-reader");
      if (make) { if (r.branches[name]) return no(`There's already a branch called ${name}.`); const at = from ? find(r, from) : tip(r); if (!at) return no(`I can't find ${from}.`); r.branches[name] = at; r.head = name; return ok(`Made ${name} and switched to it.`); }
      if (!r.branches[name]) return no(`There's no branch called ${name}. Add -c to make one.`);
      if (dirty() && r.branches[name] !== tip(r)) return no("You have changes that switching could overwrite. Commit them, or git stash them first.");
      r.head = name; return ok(`Switched to ${name}.`);
    }
    case "branch": {
      if (has("-d", "-D")) { const b = args[0]; if (!b || !r.branches[b]) return no("Which branch? It has to exist."); if (b === r.head) return no("You're standing on it. Switch away first."); if (has("-d") && !holds(r, r.branches.main!, r.branches[b]) && !holds(r, tip(r), r.branches[b])) return no(`${b} has work that isn't merged. -D deletes it anyway.`); delete r.branches[b]; return ok(`Deleted ${b}.`); }
      if (args[0]) { if (r.branches[args[0]]) return no("That branch exists already."); r.branches[args[0]] = args[1] ? find(r, args[1]) ?? tip(r) : tip(r); return ok(`Made ${args[0]}. You're still on ${r.head}.`); }
      return ok(Object.keys(r.branches).map((b) => `${b === r.head ? "*" : " "} ${b}`).join("\n"));
    }
    case "log": { const ids = line(r, tip(r)); return ok(ids.map((id) => `${id} ${r.commits[id]!.msg}`).join("\n")); }
    case "diff": { const f = has("--staged", "--cached") ? staged() : changed(); return ok(f.length ? f.map((x) => `${x}: 2 lines changed`).join("\n") : has("--staged", "--cached") ? "Nothing is picked." : "No changes that aren't picked."); }
    case "restore": {
      const f = args.filter((a) => a !== "."), all = args.includes("."), un = has("--staged"); if (!args.length) return no("Which file? Try: git restore --staged notes.txt");
      const wrong = f.find((a) => !(a in r.files)); if (wrong) return no(`There's no file called ${wrong}.`);
      const hit = Object.keys(r.files).filter((x) => (all || f.includes(x)) && r.files[x] === (un ? "staged" : "changed")); for (const x of hit) r.files[x] = un ? "changed" : "same";
      return ok(hit.length ? (un ? `Unpicked ${hit.join(", ")}. The changes are still in the file.` : `Threw away the changes in ${hit.join(", ")}. They can't be brought back.`) : "Nothing to undo there.");
    }
    case "stash": {
      if (args[0] === "pop") { if (!r.stash) return no("There's nothing put away."); if (dirty()) return no("Commit or restore what you have first."); for (const f of r.stash) r.files[f] = "changed"; const n = r.stash.length; r.stash = null; return ok(`Brought back ${s(n, "file")}.`); }
      if (args[0] && args[0] !== "push") return no("Here it's git stash, then git stash pop.");
      if (!dirty()) return ok("Nothing to put away."); if (r.stash) return no("One pile at a time here. git stash pop first.");
      r.stash = [...staged(), ...changed()]; for (const f of r.stash) r.files[f] = "same"; return ok("Put your changes away. git stash pop brings them back.");
    }
    case "fetch": { const from = r.remote.main; r.remote.main = r.server; return ok(from === r.server ? "Nothing new." : `origin/main moved from ${from} to ${r.server}. Your branches haven't changed.`); }
    case "pull": {
      if (r.head !== "main") return no("This branch has nothing to pull. To bring in main: git fetch, then git rebase origin/main.");
      r.remote.main = r.server; if (holds(r, tip(r), r.server)) return ok("Already up to date."); if (!holds(r, r.server, tip(r))) return no("Your main and the project's have both moved. That's why work goes on a branch.");
      r.branches.main = r.server; return ok(`Your main is now at ${r.server}.`);
    }
    case "merge": case "rebase": {
      const at = args[0] ? find(r, args[0]) : null; if (!at) return no(`I can't find ${args[0] ?? "that"}. Try: git ${cmd} origin/main`); if (dirty()) return no("Commit your changes, or git stash them first.");
      const mine = tip(r); if (holds(r, mine, at)) return ok("Already up to date."); if (holds(r, at, mine)) { r.branches[r.head] = at; return ok(`Moved forward to ${at}. Nothing to combine.`); }
      if (cmd === "merge") { r.branches[r.head] = add(r, { from: mine, also: at, msg: `Merge ${args[0]}`, by: "git", files: [] }); return ok(`Joined the two in a new commit, ${tip(r)}.`); }
      const base = new Set(line(r, at)), move = line(r, mine).filter((id) => !base.has(id) && !r.commits[id]!.also).reverse(); let to = at;
      for (const id of move) to = add(r, { ...r.commits[id]!, from: to, also: undefined }); r.branches[r.head] = to;
      return ok(`Put your ${s(move.length, "commit")} on top of ${args[0]}, as new commits.`);
    }
    case "push": {
      const force = has("--force-with-lease", "--force", "-f"), odd = strange("-u", "--set-upstream", "--force-with-lease", "--force", "-f"); if (odd) return odd;
      const b = args[1] ?? r.head; if (args[0] && args[0] !== "origin") return no(`There's no remote called ${args[0]}. Yours is origin.`); if (!r.branches[b]) return no(`There's no branch called ${b}.`);
      if (b === "main") return no("The project doesn't let you push to main. Push a branch, and open a pull request from it.");
      const was = r.remote[b], now = r.branches[b]; if (!was && !has("-u", "--set-upstream") && !args.length) return no(`origin doesn't have this branch yet. Try: git push -u origin ${b}`);
      if (was === now) return ok("Everything is already there."); if (was && !holds(r, now, was) && !force) return no("origin has commits your branch doesn't, because you rewrote them. If they're only yours: git push --force-with-lease");
      r.remote[b] = now; return ok(`${was ? "Updated" : "New branch"} origin/${b}. ${was ? "The pull request shows it now." : "Now you can open a pull request."}`);
    }
    case "reset": {
      const at = find(r, args[0] ?? "HEAD"); if (!at) return no(`I can't find ${args[0]}.`); const hard = has("--hard"), soft = has("--soft"), gone = line(r, tip(r)).filter((id) => !line(r, at).includes(id));
      if (hard) for (const f of Object.keys(r.files)) r.files[f] = "same"; else { for (const id of gone) for (const f of r.commits[id]!.files) r.files[f] = soft ? "staged" : "changed"; if (!soft) for (const f of staged()) r.files[f] = "changed"; }
      r.branches[r.head] = at; return ok(`${r.head} is at ${at}.${hard ? " Anything you hadn't committed is gone." : gone.length ? ` The changes are still here, ${soft ? "picked" : "not picked"}.` : ""}`);
    }
    case "revert": {
      const at = find(r, args[0] ?? ""); if (!at) return no("Which commit? Give its id, or HEAD."); if (dirty()) return no("Commit your changes, or git stash them first."); if (r.commits[at]!.also) return no("Undoing a merge needs more choices than this practice has.");
      r.branches[r.head] = add(r, { from: tip(r), msg: `Revert "${r.commits[at]!.msg}"`, by: "you", files: r.commits[at]!.files }); return ok(`Made ${tip(r)}, which does the opposite of ${at}. Both stay in the history.`);
    }
    case "cherry-pick": { const at = find(r, args[0] ?? ""); if (!at) return no("Which commit? Give its id."); if (holds(r, tip(r), at)) return no("You already have that one."); r.branches[r.head] = add(r, { ...r.commits[at]!, from: tip(r), also: undefined }); return ok(`Copied ${at} here as ${tip(r)}.`); }
    case "tag": { if (!args[0]) return ok(Object.keys(r.tags).join("\n") || "No tags yet."); if (r.tags[args[0]]) return no(`${args[0]} exists already. A tag is meant to stay put.`); const at = find(r, args[1] ?? "HEAD"); if (!at) return no(`I can't find ${args[1]}.`); r.tags[args[0]] = at; return ok(`${args[0]} now means ${at}, for good.`); }
    case undefined: return no("Try: git status");
    default: return no(`This practice repo doesn't know git ${cmd}. The real git might.`);
  }
}

/** What each part of a command is for, said while it's typed. */
const MEANS: Record<string, string> = {
  status: "Shows what changed, and what's picked.", add: "Picks files for your next commit.", commit: "Saves what you picked as one step.", "-m": "The message comes next.", "-am": "Picks every changed file, and the message comes next.", "--amend": "Replaces your last commit instead of adding one.", "--no-edit": "Keeps the old message.",
  switch: "Moves you to another branch.", checkout: "The older name for switch.", "-c": "Makes the branch first.", "-b": "Makes the branch first.", branch: "Lists branches, or makes one.", "-d": "Deletes it, if its work is merged.", "-D": "Deletes it, merged or not.",
  log: "Lists the commits behind you.", diff: "Shows the lines that changed.", restore: "Puts a file back.", "--staged": "Only unpicks it. Your changes stay.", stash: "Puts unfinished work away for later.", pop: "Brings it back.",
  fetch: "Gets the news from GitHub. Your files don't change.", pull: "Gets the news and moves you onto it.", merge: "Joins another branch into yours.", rebase: "Moves your commits on top of another branch.", push: "Sends your commits to GitHub.", "-u": "Remembers where, so next time it's just git push.", "--force-with-lease": "Replaces the branch on GitHub, unless somebody else added to it.", "--force": "Replaces it whatever is there. Prefer --force-with-lease.", "-f": "Replaces it whatever is there. Prefer --force-with-lease.",
  reset: "Moves your branch to another commit.", "--soft": "Keeps the changes, picked.", "--hard": "Throws away whatever isn't committed.", revert: "Adds a commit that does the opposite of an old one.", "cherry-pick": "Copies one commit here.", tag: "Gives a commit a name that stays put.",
  origin: "Your copy on GitHub.", main: "The branch everybody builds on.", "origin/main": "Where main was on GitHub when you last looked.", HEAD: "Where you're standing.", ".": "Every changed file.",
};
export function means(part: string, r: Repo): string {
  const n = /^(HEAD|[\w/-]+)~(\d+)$/.exec(part);
  return part === "git" ? "The tool. Every command starts with it." : n ? `${s(Number(n[2]), "commit")} before ${n[1]}.` : MEANS[part] ?? (part in r.files ? "A file in the repo." : r.commits[part] ? `The commit "${r.commits[part]!.msg}".` : part in r.branches ? "One of your branches." : r.tags[part] ? "A tag." : /^["']/.test(part) ? "What you did, in a few words." : "A name you choose.");
}
export const parts = (typed: string) => typed.match(/"[^"]*"?|'[^']*'?|\S+/g) ?? [];
