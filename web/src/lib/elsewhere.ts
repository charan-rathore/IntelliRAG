/**
 * When a bug report's error stops inside another project.
 * A report is filed where somebody met the bug, and the code that broke can be in a package that project only uses.
 * The stack trace says which. That is a place to look, not a verdict: the project may be calling it wrong
 * (measured in eval/elsewhere). No AI is involved.
 */
export type Stop = { /** The package, as you'd install it. */ name: string; from: "pypi" | "npm" | "go"; file: string; line: number; /** The last file of this project's own before it, when the trace has one. */ ours: string | null; /** What the error says. */ error: string | null; /** Known without asking: a Go path is the address. */ repo?: string };
export type Told = { repo: string; number: number; title: string; url: string; state: "open" | "closed" | "merged" };
type Ask = <T>(path: string) => Promise<T>;
type Get = (url: string) => Promise<unknown>;

/** Names you import that aren't the names you install. */
const INSTALLED: Record<string, string> = { cv2: "opencv-python", pil: "pillow", yaml: "pyyaml", sklearn: "scikit-learn", skimage: "scikit-image", bs4: "beautifulsoup4", dateutil: "python-dateutil", attr: "attrs", openssl: "pyopenssl", crypto: "pycryptodome", jwt: "pyjwt", dotenv: "python-dotenv", serial: "pyserial", git: "gitpython", fitz: "pymupdf", usb: "pyusb", websocket: "websocket-client", pkg_resources: "setuptools", docx: "python-docx", discord: "discord.py", telegram: "python-telegram-bot", zmq: "pyzmq", mpl_toolkits: "matplotlib", _pytest: "pytest" };
type Frame = { path: string; line: number; name: string | null; inside: string };
const PY = /File "([^"\n]+)", line (\d+)/g, JS = /\bat (?:async (?!.*\())?(?:[^\n(]*\()?((?:file:\/\/)?[^\s()]+?\.[cm]?[jt]sx?):(\d+)(?::\d+)?\)?/g, GO = /([^\s()]+\.go):(\d+)/g;
/** The language's own code isn't a project you'd look in, so the frame before it counts. */
const BUILT_IN = /\/lib\/(?:python\d[\d.]*|\w+\/lib\/python[\d.]+)\/(?!(?:site|dist)-packages)|\/python\d+\/lib\/(?!site-packages)|^<|^node:|(?:^|\/)internal\/|\/(?:go|libexec)\/src\/(?!.*pkg\/mod)/i;

function frame(raw: string, line: string, from: Stop["from"]): Frame {
  const path = raw.replace(/\\/g, "/").replace(/^file:\/\//, ""), at = { path, line: Number(line) };
  if (from === "pypi") { const m = /^.*(?:site|dist)-packages\/(([^/]+?)(?:\.py)?(?:\/.*)?)$/.exec(path); return { ...at, name: m?.[2] ?? null, inside: m?.[1] ?? path }; }
  if (from === "npm") { const m = /^.*node_modules\/(((?:@[^/]+\/)?[^/.][^/]*)\/.+)$/.exec(path); return { ...at, name: m?.[2] ?? null, inside: m?.[1] ?? path }; }
  const m = /^.*pkg\/mod\/((github\.com\/[^/]+\/[^/@]+)[^@]*@[^/]+\/(.+))$/.exec(path); return { ...at, name: m?.[2] ?? null, inside: m?.[3] ?? path };
}

const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
/** Whether a package is this project under another roof: installed from its own source, or one of its workspaces. */
function isOurs(name: string, repo: string, files: ReadonlySet<string>, folders: ReadonlySet<string>): boolean {
  const [owner = "", short = ""] = repo.split("/").map(plain), bare = name.replace(/^@[^/]+\//, ""), scope = /^@([^/]+)/.exec(name)?.[1], is = plain(bare);
  return is === short || name.toLowerCase() === `github.com/${repo}`.toLowerCase() || is === `${short}js` || is === `py${short}` || is === `${short}py` || (!!scope && (plain(scope) === owner || plain(scope) === short))
    || [name, bare, bare.replace(/-/g, "_")].some((n) => folders.has(n) || files.has(`${n}.py`) || files.has(`src/${n}.py`));
}
const held = new WeakMap<string[], { files: Set<string>; folders: Set<string> }>();
/** Folders that are a package of their own. Tests and bundled copies of other people's don't count. */
function packagesIn(list: string[]) {
  let h = held.get(list);
  if (!h) {
    h = { files: new Set(list), folders: new Set() };
    for (const f of list) { const m = /^(.*?)([^/]+)\/(?:__init__\.py|package\.json)$/.exec(f); if (m && !/(?:^|\/)(?:_?vendor(?:ed)?|third_party|node_modules|extern(?:al)?|tests?|fixtures?|examples?|playground)\//i.test(m[1]!)) h.folders.add(m[2]!); }
    held.set(list, h);
  }
  return h;
}

/** Python puts what went wrong under its trace, JavaScript and Go above it. */
function errorIn(trace: string, from: Stop["from"], body: string): string | null {
  const said = from === "pypi" ? /^(?!\s)(?:E\s+)?([\w.]*(?:Error|Exception|Warning|Exit|Interrupt|Failure|Timeout)\b(?::[^\n]*)?)/m.exec(body.slice(body.indexOf(trace) + trace.length))?.[1] : [...body.slice(0, body.indexOf(trace)).matchAll(from === "go" ? /^(panic: [^\n]+|fatal error: [^\n]+)/gm : /\b(\w*Error(?: \[\w+\])?: [^\n]+)/g)].at(-1)?.[1];
  // A build runner's own last words say that something failed, not what.
  return said && !/^Error: (?:Process completed|Command failed)/.test(said) ? said.trim().slice(0, 300) : null;
}

/** The other project a report's error stops in, or null: no trace, or it stops in this one. */
export function stopsIn(body: string | null, repo: string, list: string[]): Stop | null {
  const text = body ?? "", { files, folders } = packagesIn(list);
  for (const [re, from] of [[PY, "pypi"], [JS, "npm"], [GO, "go"]] as const) {
    const found = [...text.matchAll(re)]; if (found.length < 2) continue;
    const all = found.map((m) => frame(m[1]!, m[2]!, from));
    if (from === "pypi") all.reverse(); // the last one printed is where it broke
    const own = (f: Frame) => (f.name ? isOurs(f.name, repo, files, folders) : false), seen = all.filter((f) => f.name || !BUILT_IN.test(f.path)), at = seen[0];
    if (!at?.name || own(at)) return null;
    const name = from === "pypi" ? (INSTALLED[at.name.toLowerCase()] ?? at.name) : at.name;
    return { name: from === "go" ? name.split("/").pop()! : name, from, file: at.inside, line: at.line, ours: seen.find(own)?.inside ?? null, error: errorIn((from === "pypi" ? found.at(-1)! : found[0]!)[0], from, text), ...(from === "go" && { repo: name.replace("github.com/", "") }) };
  }
  return null;
}

export type Link = { repo: string; number: number };
const key = (l: Link) => `${l.repo}#${l.number}`.toLowerCase();
/** Issues and pull requests in other projects that a text links to, in the order it does. Code and hidden notes are left out. */
export function pointsTo(text: string, repo: string): Link[] {
  const said = text.replace(/```[\s\S]*?```|<!--[\s\S]*?-->|^>.*$/gm, " "), out = new Map<string, Link>();
  for (const m of said.matchAll(/github\.com\/([\w.-]+\/[\w.-]+)\/(?:issues|pull)\/(\d+)|(?<![\w/.-])([\w-]+\/[\w.-]+)#(\d+)\b/g)) {
    const to = (m[1] ?? m[3])!, number = Number(m[2] ?? m[4]);
    if (to.toLowerCase() !== repo.toLowerCase()) out.set(key({ repo: to, number }), { repo: to, number });
  }
  return [...out.values()];
}

const GITHUB = /github\.com[/:]([\w.-]+\/[\w.-]+?)(?:\.git)?(?:[/#?]|$)/i;
/** Where a package's code lives, as its own listing says. */
export async function homeOf(stop: Stop, get: Get): Promise<string | null> {
  if (stop.repo) return stop.repo;
  if (stop.from === "npm") { const r = ((await get(`https://registry.npmjs.org/${stop.name.replace("/", "%2f")}/latest`)) as { repository?: string | { url?: string } }).repository, url = typeof r === "string" ? r : r?.url; return GITHUB.exec(url ?? "")?.[1] ?? (/^(?:github:)?([\w.-]+\/[\w.-]+)$/.exec(url ?? "")?.[1] || null); }
  const info = ((await get(`https://pypi.org/pypi/${encodeURIComponent(stop.name)}/json`)) as { info?: { project_urls?: Record<string, string> | null; home_page?: string | null } }).info, urls = Object.entries(info?.project_urls ?? {});
  const best = [...urls.filter(([k]) => /source|code|repo|github/i.test(k)), ...urls.filter(([k]) => !/sponsor|fund|donat/i.test(k)), ["", info?.home_page ?? ""]].map(([, u]) => GITHUB.exec(u!)?.[1]).find((r) => r && !/^sponsors\//i.test(r));
  // An import name can be somebody else's package on PyPI, so the address has to look like the name.
  return best && (Object.values(INSTALLED).includes(stop.name) || plain(best).includes(plain(stop.name)) || plain(stop.name).includes(plain(best.split("/")[1]!))) ? best : null;
}

/** The part of an error everybody who hits it sees: no paths, numbers, addresses or quoted values. */
export function asSearched(error: string): string {
  const [, kind = "", rest = ""] = /^(?:[\w]+\.)*(\w+)(?: \[\w+\])?:?\s*(.*)$/.exec(error) ?? [];
  const words = rest.replace(/(['"`])(?:(?!\1).)*[/\\\d](?:(?!\1).)*\1/g, " ").replace(/https?:\S+|\S*[/\\]\S*|0x[\da-f]+|\b\d[\d.,x]*\b/gi, " ").replace(/[^\w\s'.-]/g, " ").replace(/(?<!\w)['.-]+|['.-]+(?!\w)/g, " ").split(/\s+/).filter((w) => w.length > 1);
  return [kind, ...words.slice(0, 9)].filter(Boolean).join(" ").slice(0, 140);
}

const flat = (t: string) => ` ${t.toLowerCase().replace(/\[[\d;]*m\b/g, " ").replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;
/**
 * Whether a text has this very error in it, and not only its words. What changes from one person to the next is cut out,
 * and the longest piece left has to be there as it is. A short piece ("of undefined") would fit anything.
 */
export function sameError(error: string, text: string): boolean {
  const [, kind = "", rest = ""] = /^(?:[\w]+\.)*(\w+)(?: \[\w+\])?:?\s*(.*)$/.exec(error) ?? [];
  const parts = `${kind} ${rest}`.split(/(['"`])(?:(?!\1).)*[/\\\d](?:(?!\1).)*\1|https?:\S+|\S*[/\\]\S*|0x[\da-f]+|\b\d[\d.,x]*\b/i).filter((p): p is string => !!p && p.length > 1).map((p) => flat(p)).sort((a, b) => b.length - a.length), best = parts[0] ?? "", long = best.trim().split(" ");
  return long.length >= (parts.length > 1 ? 5 : 2) && flat(text).includes(` ${long.slice(0, 14).join(" ")} `);
}

type Row = { body?: string | null; number: number; title: string; html_url: string; state: string; pull_request?: { merged_at?: string | null } };
const told = (repo: string, r: Row): Told => ({ repo, number: r.number, title: r.title, url: r.html_url, state: r.pull_request?.merged_at ? "merged" : r.state === "open" ? "open" : "closed" });
export type Found = { /** The other project's address, when its listing gives one. */ home: string | null; same: Told[]; linked: Told[]; searched: string | null };

/** What the other project knows: reports there with the same error, and how the ones this thread links to ended. At most six requests. `links` are the report's own. */
export async function lookElsewhere(repo: string, number: number, stop: Stop | null, links: Link[], ask: Ask, get: Get): Promise<Found> {
  // An issue that was deleted or is private is an answer. A lookup GitHub refused isn't, and "no links" would be untrue.
  const refused: unknown[] = [], or = <T,>(empty: T) => (e: unknown): T => { if ((e as { status?: number } | null)?.status !== 404) refused.push(e); return empty; };
  const thread = ask<Array<{ body?: string | null }>>(`/repos/${repo}/issues/${number}/comments?per_page=100`).catch(or<Array<{ body?: string | null }>>([])), home = stop ? await homeOf(stop, get).catch(() => null) : null;
  const same_ = home?.toLowerCase() === repo.toLowerCase(), searched = home && !same_ && stop?.error ? asSearched(stop.error) : null;
  const all = [...links, ...pointsTo((await thread).map((c) => c.body ?? "").join("\n\n"), repo)].filter((l, i, every) => every.findIndex((e) => key(e) === key(l)) === i);
  const chosen = all.sort((a, b) => Number(b.repo.toLowerCase() === home?.toLowerCase()) - Number(a.repo.toLowerCase() === home?.toLowerCase())).slice(0, 3);
  const search = (at: string) => ask<{ items: Row[] }>(`/search/issues?per_page=10&q=${encodeURIComponent(`repo:${at} is:issue ${searched}`)}`).then((r) => r.items.filter((i) => sameError(stop!.error!, `${i.title}\n${i.body ?? ""}`)).slice(0, 3).map((i) => told(at, i)));
  const [same, linked] = await Promise.all([
    // Search doesn't follow a project that moved, and a package's listing often has the old address.
    searched?.includes(" ") ? search(home!).catch(async (e: unknown) => { const now = (await ask<{ full_name: string }>(`/repos/${home}`)).full_name; if (now.toLowerCase() === home!.toLowerCase()) throw e; return search(now); }) : [],
    Promise.all(chosen.map((l) => ask<Row>(`/repos/${l.repo}/issues/${l.number}`).then((r) => told(l.repo, r), or<Told | null>(null)))),
  ]);
  const known = linked.filter((l): l is Told => !!l), have = new Set(known.map(key));
  if (!same.length && !known.length && refused.length) throw refused[0];
  return { home: same_ ? null : home, same: same.filter((s) => !have.has(key(s))), linked: known, searched };
}
