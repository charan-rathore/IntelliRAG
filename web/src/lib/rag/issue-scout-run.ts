/**
 * Fetches what Issue Scout ranks: a repository's open issues, its language mix
 * and file tree, and (optionally) a contributor's public profile. All of it is
 * public GitHub data. Runs on the server, or in the visitor's browser when the
 * server has used up GitHub's allowance (issue-scout.browser.ts), so nothing
 * here may need Node.
 */
import { calm, calmPost } from "../calm";
import type { Jev } from "../jev";
import { JevError } from "../jev";
import { type Fit, fitOf, worthOfFit } from "./jev-fit";
import { askFirstFor, barredBy, barredByForm, claimingOf, gateOf, labelRule, PR_TEMPLATE, ruleOf, testCommandIn } from "../contributing-facts";
import { type Link, pointsTo, type Stop, stopsIn } from "../elsewhere";
import { repoFrom } from "../landing-repo";
import type { WebHit } from "../web-search/types";
import { GithubApiError, fileText, githubApi, githubThreads } from "./github";
import {
  type ScoredIssue,
  buildGuide,
  FRIENDLY_LABEL,
  issuesFixedBy,
  issuesNamedBy,
  locateFiles,
  rankIssues,
  landedOn,
  triedOn,
  type ContributorProfile,
  type Reason,
  type GuideStep,
  type FileLead,
  type ScoutIssue,
  waitsFor,
  suggestTestFile,
} from "./issue-scout";
import { type ClosedPull, type Opened, recordOf, stretches, type Welcome, landedByHand, welcomeOf } from "./welcome";
import { issueMap, type MapIssue } from "./issue-map";
import { worthOf } from "./issue-worth";

/** What needs a server: the project's code, and the web. */
export type ScoutHelp = {
  /** Better leads for these issues, from the code itself. Null when it can't be read. */
  fromCode: (owner: string, repo: string, branch: string, asks: CodeAsk[]) => Promise<FileLead[][] | null>;
  /** Nobody else to hand over to when GitHub says stop. */
  last?: boolean;
  /** Called as soon as the branch is known, so the code can be on its way while the issues are read. */
  prepare?: (owner: string, repo: string, branch: string) => void;
  /** Where to keep a project that was just read. Without one, every run reads it again. */
  shelf?: Shelf;
  search?: { calls: number; run: (error: string) => Promise<WebHit[]> };
};
export type CodeAsk = { title: string; body: string | null; named: FileLead[] };

/** Pages of 100, newest activity first. GitHub lists issues and pull requests together, so one read finds both. */
const PAGES = 3;
const COMMENT_FETCH = 8;
const MAX_TREE_FILES = 20_000;
const HALF = "GitHub stopped answering part way, so only the most recently active issues were read.";

type RawIssue = {
  number: number;
  title: string;
  body: string | null;
  html_url: string;
  labels: Array<string | { name?: string }>;
  comments: number;
  reactions?: { total_count?: number };
  created_at: string;
  updated_at: string;
  assignees?: Array<{ login: string }>;
  user?: { login: string };
  pull_request?: unknown;
  state?: string;
  milestone?: { title?: string; state?: string } | null;
};

const NAME = /^[A-Za-z0-9](?:[A-Za-z0-9._-]{0,98})$/;

/** A repository, however it was copied; with an issue number when the link was to one. */
export function parseRepoInput(input: string): { owner: string; repo: string; issue?: number } | null {
  const name = repoFrom(input);
  if (!name) return null;
  const [owner, repo] = name.split("/") as [string, string], issue = /\/(?:issues|pull)\/(\d{1,9})(?:\D|$)/.exec(input)?.[1];
  return { owner, repo, ...(issue ? { issue: Number(issue) } : {}) };
}

/** "Backlog" and "Future" are where issues go so that nobody has to plan them. */
const LATER = /^\W*(?:backlog|future|some ?day|later|icebox|unplanned|untriaged|triage|parking lot|wish ?list|long[- ]term|needs? .*|no milestone|x|next(?: major)?)\W*$/i;
export function toScoutIssue(raw: RawIssue): ScoutIssue {
  return {
    number: raw.number,
    title: raw.title,
    body: raw.body,
    url: raw.html_url,
    labels: raw.labels.map((l) => (typeof l === "string" ? l : (l.name ?? ""))).filter(Boolean),
    comments: raw.comments,
    reactions: raw.reactions?.total_count ?? 0,
    createdAt: raw.created_at,
    updatedAt: raw.updated_at,
    assignees: (raw.assignees ?? []).map((a) => a.login),
    author: raw.user?.login ?? "",
    ...(raw.milestone?.title && raw.milestone.state !== "closed" && !LATER.test(raw.milestone.title) ? { milestone: raw.milestone.title.slice(0, 60) } : {}),
  };
}

/** The address of a project's own bug tracker, from its README or guide. */
export function trackerIn(texts: string[], repo: string): string | null {
  for (const t of texts) for (const m of t.matchAll(/https?:\/\/[^\s)>\]"'`]+/g)) {
    const at = m[0].replace(/[.,;:]+$/, "");
    if (/^https:\/\/github\.com\//i.test(at) && (!/\/(?:issues|discussions)/i.test(at) || at.toLowerCase().includes(`${repo.toLowerCase()}/issues`))) continue;
    if (/\b(?:issues?|bugs?|bugzilla|jira|trac|tickets?|tracker|code\.djangoproject)\b/i.test(at) && !/\.(?:svg|png)\b|badge|shields/i.test(at)) return at;
  }
  return null;
}

/** The usual test command, from which build files exist. Many projects have several, so the language most of the code is in decides. Null when unclear. */
export function guessTestCommand(files: string[], packageJson: { scripts?: Record<string, string> } | null): string | null {
  const has = (...names: string[]) => names.some((f) => files.includes(f)), node = packageJson?.scripts?.test && !/no test specified/.test(packageJson.scripts.test);
  const ways: Array<[boolean, RegExp, string | null]> = [
    [Boolean(node), /\.(?:[cm]?[jt]sx?|vue|svelte)$/, has("pnpm-lock.yaml") ? "pnpm test" : has("yarn.lock") ? "yarn test" : "npm test"],
    [has("Cargo.toml"), /\.rs$/, "cargo test"],
    [has("go.mod"), /\.go$/, "go test ./..."],
    [has("pyproject.toml", "setup.py", "pytest.ini", "tox.ini"), /\.pyx?$/, files.some((f) => /(^|\/)(test_[^/]+|[^/]+_test)\.py$/.test(f)) ? "pytest" : null],
    [has("pom.xml"), /\.(?:java|kt|scala)$/, "mvn test"],
    [has("build.gradle", "build.gradle.kts"), /\.(?:java|kt|scala|groovy)$/, "./gradlew test"],
    [has("x.py") && has("Cargo.toml"), /\.rs$/, "./x test"],
    [files.includes("src/all.bash") && files.includes("src/make.bash"), /\.go$/, "cd src && ./all.bash"],
    [files.includes("tests/runtests.py"), /\.py$/, "python tests/runtests.py"],
    [has("Gemfile") && files.some((f) => f.startsWith("spec/")), /\.rb$/, "bundle exec rspec"],
  ];
  const found = ways.filter(([is]) => is).map(([, code, run]) => ({ run, n: files.filter((f) => code.test(f)).length }));
  // Between two ways for one language, the project's own beats the usual one, and it's listed later.
  return found.reverse().sort((x, y) => y.n - x.n)[0]?.run ?? null;
}

export async function fetchProfile(login: string, token?: string): Promise<ContributorProfile> {
  if (!NAME.test(login)) throw new Error("Not a valid GitHub username.");
  const [repos, merged] = await Promise.all([
    githubApi<Array<{ language: string | null; fork: boolean; pushed_at: string }>>(
      `/users/${login}/repos?per_page=100&sort=pushed`,
      token,
    ),
    githubApi<{ total_count: number; items: Array<{ title: string; repository_url: string }> }>(
      `/search/issues?q=${encodeURIComponent(`author:${login} is:pr is:merged`)}&per_page=50&sort=updated`,
      token,
    ),
  ]);
  // Recent work weighs more: a repo pushed this year counts fully, older ones fade.
  const languages: Record<string, number> = {};
  const now = Date.now();
  for (const r of repos) {
    if (!r.language) continue;
    const ageYears = (now - Date.parse(r.pushed_at)) / (365 * 86_400_000);
    languages[r.language] = (languages[r.language] ?? 0) + Math.max(0.2, 1 - ageYears / 3);
  }
  return {
    login,
    languages,
    mergedPrTitles: merged.items.map((i) => i.title),
    mergedPrCount: merged.total_count,
  };
}

/**
 * What's open: the recently active issues, every issue the maintainers marked
 * for newcomers (often too quiet to be in the first pages), and the pull
 * requests, which say which of those issues are already being fixed.
 */
async function readOpen(owner: string, repo: string, token: string | undefined, notes: string[]): Promise<RawIssue[]> {
  const base = `/repos/${owner}/${repo}`, found = new Map<number, RawIssue>();
  const add = (list: RawIssue[]) => { for (const i of list) if (!found.has(i.number)) found.set(i.number, { ...i, body: calmPost(i.body) }); };
  for (let page = 1; page <= PAGES; page += 1) {
    const list = await githubApi<RawIssue[]>(`${base}/issues?state=open&per_page=100&sort=updated&page=${page}`, token).catch((e) => { if (page === 1) throw e; return null; });
    if (!list) { notes.push(HALF); break; }
    add(list);
    if (list.length < 100) return [...found.values()];
  }
  const [labels, prs] = await Promise.all([
    githubApi<Array<{ name: string }>>(`${base}/labels?per_page=100`, token).catch(() => []),
    githubApi<RawIssue[]>(`${base}/pulls?state=open&per_page=100&sort=created&direction=desc`, token).catch(() => []),
  ]);
  add(prs.map((p) => ({ ...p, pull_request: {} })));
  const friendly = labels.map((l) => l.name).filter((n) => FRIENDLY_LABEL.test(n)).slice(0, 3);
  for (const list of await Promise.all(friendly.map((l) => githubApi<RawIssue[]>(`${base}/issues?state=open&per_page=50&sort=updated&labels=${encodeURIComponent(l)}`, token).catch(() => [])))) add(list);
  return [...found.values()];
}

/** Two searches and the team list. Any one missing would skew the count, so then it isn't given. */
export async function readRecord(owner: string, repo: string, token: string | undefined): Promise<Welcome | null> {
  type Found = { total_count: number; items: Array<Omit<Opened, "merged_at"> & { pull_request?: { merged_at?: string | null } }> };
  const [team, ...pages] = await Promise.all([
    githubApi<Array<{ login: string }>>(`/repos/${owner}/${repo}/assignees?per_page=100`, token),
    ...stretches(Date.now()).map((when) => githubApi<Found>(`/search/issues?per_page=100&sort=created&order=desc&q=${encodeURIComponent(`repo:${owner}/${repo} is:pr created:${when}`)}`, token)),
  ]) as [Array<{ login: string }>, ...Found[]];
  return recordOf(pages.flatMap((p) => p.items.map((i) => ({ ...i, merged_at: i.pull_request?.merged_at ?? null }))), new Set(team.map((t) => t.login.toLowerCase())), pages.some((p) => p.total_count > p.items.length));
}

export type ScoutResult = {
  repo: string;
  defaultBranch: string;
  testCommand: string | null;
  profile: { login: string; languages: string[]; mergedPrCount: number } | null;
  considered: number;
  /** Open issues left out of the running because a pull request for them is already open. */
  alreadyBeingFixed: number;
  /** Where a project that doesn't use GitHub's issues keeps them, when it says. */
  tracker?: string | null;
  picks: Array<{
    number: number;
    title: string;
    url: string;
    labels: string[];
    score: number;
    pickable: boolean;
    reasons: Reason[];
    /** Why somebody would be glad it's fixed, the strongest first. */
    matters: string[];
    /** The strongest of those in a few words. Null when only the reporter has asked. */
    wanted: string | null;
    /** What the person's own decision model made of it. A guess. */
    fit?: Fit;
    leads: FileLead[];
    /** The test the first file's name points at. History knows better (lib/past-fixes), but this costs nothing. */
    namedTest: string | null;
    guide: GuideStep[];
    missing: string[];
    /** The other project its error stops in, when it isn't this one. */
    stop: Stop | null;
    /** Issues in other projects the report links to. */
    links: Link[];
    /** Web results for the issue's error message. Not evidence; leads to read. */
    seenElsewhere: WebHit[];
  }>;
  /** Every open issue that was read, most critical first. Empty when one issue was asked about. */
  all: MapIssue[];
  /** How it treats pull requests from outside. Null when that couldn't be read. */
  welcome: Welcome | null;
  notes: string[];
  /** When GitHub was asked. A shared answer can be a little old, and whether an issue is free is about now. */
  readAt: string;
};

type Comment = { body?: string; author_association?: string; created_at?: string; user?: { login: string } | null };
/** A thread's comments. GitHub lists the oldest first, so a long one is read from its last two pages: that's where the news is. */
async function readThread(owner: string, repo: string, issue: { number: number; comments: number }, token: string | undefined): Promise<Comment[]> {
  const last = Math.max(1, Math.ceil(issue.comments / 100));
  const read = (page: number) => githubApi<Comment[]>(`/repos/${owner}/${repo}/issues/${issue.number}/comments?per_page=100${page > 1 ? `&page=${page}` : ""}`, token);
  return (await Promise.all(last > 1 ? [read(last - 1), read(last)] : [read(1)])).flat();
}
/**
 * Several threads in one request, where that's possible: a request each used to be a third of what a search costs. With
 * a token GitHub answers for all of them at once. Without one, a small project's latest hundred comments often hold
 * them. A thread only counts as read when every comment it says it has is there; the others are read one by one.
 */
async function readTogether(owner: string, repo: string, issues: Array<{ number: number; comments: number }>, threads: Map<number, Promise<Comment[]>>, small: boolean, token: string | undefined): Promise<void> {
  const need = issues.filter((i) => i.comments <= 100 && !threads.has(i.number));
  if (need.length < 3 || !(token || small)) return;
  const got = new Map<number, Comment[]>();
  if (token) for (const [n, c] of await githubThreads(owner, repo, need.map((i) => i.number), token).catch(() => [])) got.set(n, c);
  else {
    const latest = await githubApi<Array<Comment & { issue_url?: string }>>(`/repos/${owner}/${repo}/issues/comments?sort=updated&direction=desc&per_page=100`, token).catch(() => []);
    if (Array.isArray(latest)) for (const c of latest) { const n = Number(/\/(\d+)$/.exec(c.issue_url ?? "")?.[1]); if (n) got.set(n, [...(got.get(n) ?? []), c]); }
  }
  for (const i of need) {
    const all = got.get(i.number);
    if (all && all.length >= i.comments) threads.set(i.number, Promise.resolve(all.sort((x, y) => (x.created_at ?? "").localeCompare(y.created_at ?? ""))));
  }
}

type ProjectRead = Awaited<ReturnType<typeof readProject>>;
/** Projects read a moment ago, so opening a second issue doesn't read the project again. */
export type Shelf = Map<string, { at: number; read: Promise<ProjectRead> }>;
const SHELF_MS = 10 * 60_000, SHELF_SIZE = 24;

/** Everything about a project that doesn't depend on who asks or which issue: its open work, its files, its rules. */
async function readProject(owner: string, repo: string, token: string | undefined, prepare: ScoutHelp["prepare"]) {
  const notes: string[] = [];
  // A deployment token may be able to read private repositories. Issue titles, bodies and comment threads from one
  // must never leave through an unauthenticated route, so the repository is checked before anything is read from it.
  // A private repository answers as if it did not exist, which is also what GitHub does for a token without access.
  const visibility = await githubApi<{ private?: boolean; visibility?: string; default_branch?: string; archived?: boolean; has_issues?: boolean; full_name?: string }>(
    `/repos/${owner}/${repo}`,
    token,
  ).catch((error) => {
    // A rate limit is reported as one; anything else (missing, private to this token) as not found.
    if (error instanceof GithubApiError && (error.status === 403 || error.status === 429)) throw error;
    return null;
  });
  // Fail closed: only an explicit "private: false" (and no non-public visibility) counts as public.
  const isPublic =
    visibility !== null &&
    visibility.private === false &&
    (visibility.visibility === undefined || visibility.visibility === "public");
  if (!isPublic) throw new GithubApiError(404, `/repos/${owner}/${repo}`);

  const branch = visibility.default_branch ?? "main";
  prepare?.(owner, repo, branch);
  const shut = visibility.has_issues === false;
  if (visibility.archived) notes.push("This project is archived: nobody can merge a change there any more. Look for the project that replaced it.");
  else if (shut) notes.push("This project doesn't take issues on GitHub. Its README or contributing guide says where they go.");
  const [rawIssues, repoLanguages, tree, closed, record] = await Promise.all([
    // Nothing to list, so nothing to page through.
    shut ? Promise.resolve<RawIssue[]>([]) : readOpen(owner, repo, token, notes),
    githubApi<Record<string, number>>(`/repos/${owner}/${repo}/languages`, token).catch(() => ({})),
    githubApi<{ tree: Array<{ path: string; type: string }>; truncated?: boolean }>(
      `/repos/${owner}/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
      token,
    ).catch(() => ({ tree: [], truncated: true })),
    githubApi<ClosedPull[]>(`/repos/${owner}/${repo}/pulls?state=closed&sort=updated&direction=desc&per_page=100`, token).catch(() => []),
    readRecord(owner, repo, token).catch(() => null),
  ]);
  let welcome = visibility.archived ? null : record ?? welcomeOf(Array.isArray(closed) ? closed : [], rawIssues.filter((i) => i.pull_request).length);
  // Go, Spark and PyTorch bring a change in themselves and close the pull request, so GitHub calls it unmerged. Before
  // saying that a project turns everybody away, its own history gets to answer.
  if (welcome && welcome.outside >= 5 && welcome.merged / welcome.outside < 0.1) {
    const commits = await githubApi<Array<{ commit: { message: string } }>>(`/repos/${owner}/${repo}/commits?per_page=100`, token).catch(() => []);
    welcome = landedByHand(welcome, commits.map((c) => c.commit.message));
  }
  const files = tree.tree.filter((e) => e.type === "blob").map((e) => e.path).slice(0, MAX_TREE_FILES);
  if (tree.truncated) notes.push("GitHub truncated the file tree, so some file leads may be missing.");

  // Some projects close a stranger's pull request unless its issue has the right label, and a few take none at all.
  // That matters more than which issue is easiest, so it's the first thing said.
  const rules = files.filter((f) => /^(?:\.github\/|docs\/)?contributing(?:[_-]guid(?:e|elines))?\.(?:md|rst|txt)$/i.test(f) || PR_TEMPLATE.test(f)).slice(0, 3).concat(files.filter((f) => /^(?:\.github\/|docs\/)?ai[_-]?(?:usage[_-]?)?policy\.md$/i.test(f)).slice(0, 1));
  // The files themselves come from where GitHub doesn't count, so a search leaves more of the hour for the next one.
  const readText = async (path: string) => calm((await fileText(owner, repo, branch, path)) ?? await githubApi<{ content?: string }>(`/repos/${owner}/${repo}/contents/${path.split("/").map(encodeURIComponent).join("/")}?ref=${encodeURIComponent(branch)}`, token)
    .then((r) => new TextDecoder().decode(Uint8Array.from(atob((r.content ?? "").replace(/\s/g, "")), (c) => c.charCodeAt(0)))).catch(() => ""));
  // Where the issues are kept, when it isn't here.
  const readme = shut ? files.find((f) => /^readme(?:\.\w+)?$/i.test(f)) : undefined;
  const read = await Promise.all(rules.map((path) => readText(path).then((text) => (text ? { path, text } : null))));
  const guides = read.filter((f) => f !== null), gate = gateOf(guides), claiming = claimingOf(guides);
  if (claiming.rules.length) notes.unshift(`How this project wants it done. ${claiming.rules[0]!.path} says: ${claiming.rules.slice(0, 3).filter((r) => r.text !== gate?.text).map((r) => `"${r.text}"`).join(" ")}`);
  else if (claiming.free) notes.unshift("You don't need permission to start here, its contributing guide says so. Leave a comment that you're on it, so nobody does it twice.");
  if (gate) notes.unshift(`${gate.kind === "shut" ? "This project isn't taking pull requests from outside" : "Read this before you pick one, or your pull request may be closed"}. ${gate.path} says: "${gate.text.replace(/[*`]/g, "")}"`);

  // Breaking this one gets a pull request closed however good it is, and most people learn it afterwards.
  const ai = ruleOf(guides, undefined, "ai");
  if (ai.quotes.length && ai.path && ai.quotes[0]!.text !== gate?.text) {
    // Half a rule is worse than being sent to read it: "follow two core principles:" says nothing, and a form's own question isn't one.
    const said = ai.quotes[0]!.text.replace(/[*`]/g, "").trim();
    notes.push(/[:,]$|^(?:if (?:yes|so)|edit the list)\b/i.test(said) ? `If you use AI, this project has rules about it. Read them in ${ai.path} first.` : `If you use AI: ${ai.path} says "${said}"`);
  }

  let packageJson: { scripts?: Record<string, string> } | null = null;
  if (files.includes("package.json")) {
    try { packageJson = JSON.parse(await readText("package.json")) as typeof packageJson; } catch { /* not there, or not JSON */ }
  }
  const guess = guessTestCommand(files, packageJson), said = testCommandIn(guides, guess);
  // The guide often sends you to another page. The notes a project keeps for coding agents are short and list the commands.
  const notesFile = said ? null : files.find((f) => f === "AGENTS.md") ?? files.find((f) => /^docs?\/.*(?:development|developing|dev)[-_]?guide\.(?:md|rst)$/i.test(f));
  const listed = notesFile ? testCommandIn([{ path: "CONTRIBUTING.md", text: await readText(notesFile) }], guess) : null;
  const testCommand = said ?? listed ?? guess;
  const tracker = shut ? trackerIn([...(readme ? [await readText(readme)] : []), ...guides.map((g) => g.text)], `${owner}/${repo}`) : null;
  return { tracker, branch, rawIssues, repoLanguages, files, gate, claiming, testCommand, welcome, notes, tried: triedOn(Array.isArray(closed) ? closed : []), threads: new Map<number, Promise<Comment[]>>() };
}

function fromShelf(shelf: Shelf | undefined, owner: string, repo: string, token: string | undefined, prepare: ScoutHelp["prepare"]): Promise<ProjectRead> {
  const key = `${owner}/${repo}`.toLowerCase(), was = shelf?.get(key);
  if (was && Date.now() - was.at < SHELF_MS) return was.read;
  const read = readProject(owner, repo, token, prepare);
  if (shelf) {
    shelf.delete(key);
    shelf.set(key, { at: Date.now(), read });
    // A read that failed or stopped half way is not kept: the next try may get the rest.
    const drop = () => { if (shelf.get(key)?.read === read) shelf.delete(key); };
    read.then((r) => { if (r.notes.includes(HALF)) drop(); }, drop);
    for (const old of shelf.keys()) { if (shelf.size <= SHELF_SIZE) break; shelf.delete(old); }
  }
  return read;
}

export async function scoutRepository(input: {
  repo: string;
  user?: string | null;
  /** What they'd like to work on, in their words. */
  likes?: string | null;
  first?: boolean;
  limit?: number;
  token?: string;
  /** The person's own decision model, for a second opinion on which one suits them. */
  jev?: Jev | null;
}, help: ScoutHelp): Promise<ScoutResult> {
  const target = parseRepoInput(input.repo);
  if (!target) throw new Error("Give a repository as owner/name or a github.com URL.");
  const { owner, repo, issue: asked } = target;
  const token = input.token;
  const wanted = Math.max(1, Math.min(10, input.limit ?? 5));
  // A second opinion has something to choose between.
  const limit = input.jev ? Math.min(10, wanted + 4) : wanted;

  const readAt = new Date().toISOString();
  const project = await fromShelf(help.shelf, owner, repo, token, help.prepare);
  const { tracker, branch, repoLanguages, files, gate, claiming, testCommand, welcome, tried, threads } = project, small = project.rawIssues.length < 100, rawIssues = [...project.rawIssues], notes = [...project.notes];

  // One issue was asked about: it may be too quiet, or closed, to be in what was read.
  let one: RawIssue | null = null;
  if (asked) {
    one = rawIssues.find((i) => i.number === asked) ?? (await githubApi<RawIssue>(`/repos/${owner}/${repo}/issues/${asked}`, token).then((i) => ({ ...i, body: calmPost(i.body) }), () => null));
    if (!one) notes.push(`Couldn't read issue #${asked}, so here are the project's best open issues instead.`);
    else if (one.pull_request) { notes.push(`#${asked} is a pull request, so here are the project's open issues instead.`); one = null; }
    else {
      if (one.state === "closed") notes.push(`#${asked} is already closed.`);
      if (!rawIssues.includes(one)) rawIssues.push(one);
    }
  }

  let profile: ContributorProfile | null = null;
  if (input.user) {
    try {
      profile = await fetchProfile(input.user.trim(), token);
    } catch {
      notes.push(`Couldn't read ${input.user}'s public profile, so the ranking isn't personalised.`);
    }
  }

  const fixes = new Map<number, { number: number; url: string; count: number }>();
  for (const pr of rawIssues) if (pr.pull_request) for (const n of issuesFixedBy(pr)) {
    if (n === pr.number) continue;
    const was = fixes.get(n), newest = !was || pr.number > was.number ? pr : { number: was.number, html_url: was.url };
    fixes.set(n, { number: newest.number, url: newest.html_url, count: (was?.count ?? 0) + 1 });
  }
  const named = new Map<number, { number: number; url: string }>();
  for (const pr of rawIssues) if (pr.pull_request) for (const n of issuesNamedBy(pr, `${owner}/${repo}`)) if (n !== pr.number) named.set(n, { number: pr.number, url: pr.html_url });
  const open = rawIssues.filter((i) => !i.pull_request).map(toScoutIssue), rule = labelRule(gate), known = [...new Set(open.flatMap((i) => i.labels))];
  const stillOpen = new Set(rawIssues.map((i) => i.number));
  const issues = open.map((i) => ({ ...i, waits: waitsFor(i, stillOpen) ?? undefined, openFix: fixes.get(i.number), tried: tried.get(i.number), mentionedBy: named.get(i.number), barred: (i.number === one?.number && one.state === "closed" ? `#${i.number} is closed. Only take it up again if it still happens on the newest code, and say so in the thread first.` : null) ?? barredByForm(i.body) ?? barredBy(rule, i.labels, known), askFirst: askFirstFor(claiming, i.labels, known) }));
  const spoken = issues.filter((i) => i.openFix).length;
  // First pass without comments, then read the threads of the front-runners to
  // catch "I'm working on this" and "fixed by #123", and rank again.
  const first = rankIssues(issues, profile, repoLanguages, undefined, input.first, input.likes ?? "");
  // A thread that could not be fetched stays unread (undefined), never "read and empty", so a claimed or already-fixed
  // issue can't pass as open because GitHub hiccuped.
  const unreadable = new Set<number>();
  // Told to stop once, it stops: asking for forty more threads finds nothing, and the one quiet issue left over looks like the best pick.
  let spent: GithubApiError | null = null;
  const readComments = async (s: ScoredIssue) => {
    let read = threads.get(s.issue.number);
    if (!read) {
      read = readThread(owner, repo, s.issue, token);
      threads.set(s.issue.number, read);
      read.catch(() => threads.delete(s.issue.number));
    }
    const comments = await read.catch((e: unknown) => { if (e instanceof GithubApiError && (e.status === 403 || e.status === 429)) spent = e; return null; });
    if (comments) {
      s.issue.commentBodies = comments.map((c) => calmPost(c.body));
      s.issue.commentAuthors = comments.map((c) => c.user?.login ?? "ghost");
      s.issue.commentDates = comments.map((c) => c.created_at ?? s.issue.updatedAt);
      s.issue.byMaintainer = comments.map((c) => /^(OWNER|MEMBER|COLLABORATOR)$/.test(c.author_association ?? ""));
    }
    else unreadable.add(s.issue.number);
  };
  const isUnread = (s: ScoredIssue) =>
    s.issue.comments > 0 && s.issue.commentBodies === undefined;
  const front = first.slice(0, one ? 0 : COMMENT_FETCH).filter((s) => s.issue.comments > 0);
  const readAll = async (list: ScoredIssue[]) => { await readTogether(owner, repo, list.map((s) => s.issue), threads, small, token); await Promise.all(list.map(readComments)); };
  await readAll(front);
  // Whatever a pick is ranked on has to have been read: a second ranking can promote an issue whose thread was never
  // fetched, so read the threads of the picks it selects and rank again until the returned picks are all checked.
  // Every pass reads at least one new thread or stops, so this ends within issues.length passes.
  const rank = () => { const all = rankIssues(issues, profile, repoLanguages, undefined, input.first, input.likes ?? ""); return one ? all.filter((s) => s.issue.number === one.number) : all; };
  let ranked = rank();
  while (!spent) {
    const unchecked = ranked
      .filter((s) => !unreadable.has(s.issue.number))
      .slice(0, limit)
      .filter(isUnread);
    if (!unchecked.length) break;
    await readAll(unchecked);
    ranked = rank();
  }
  // The visitor's own browser has an allowance of its own, so our server hands over. There, what was read is still worth showing.
  if (spent && (!help.last || !ranked.some((s) => s.issue.comments > 0 && !isUnread(s)))) throw spent;
  // Taken before the list is cut, and after the threads that were read had their say.
  const all = one ? [] : issueMap(ranked);
  // Nothing is returned on a thread that was never read.
  ranked = ranked.filter((s) => !isUnread(s)).slice(0, limit);
  if (spent) notes.push("GitHub's hourly limit ran out part way, so only the issues that could be checked are here. Try again within the hour for the rest.");
  else if (unreadable.size) {
    notes.push(`Couldn't read the comments on ${unreadable.size} issue(s), so they were left out of the picks.`);
  }

  // The pull requests read above are the newest hundred, open or closed. In a busy project an older one already fixes the issue,
  // so the picks get a search of their own. Six is as many as one search takes. Without an answer the picks stand as they are.
  const chosen = ranked.slice(0, 6).filter((s) => !s.issue.openFix).map((s) => s.issue);
  if (chosen.length) {
    type Found = Parameters<typeof triedOn>[0][number] & { number: number; html_url: string; title: string; body: string | null; state?: string };
    const find = (more: string) => githubApi<{ total_count?: number; items?: Found[] }>(`/search/issues?per_page=100&sort=created&q=${encodeURIComponent(`repo:${owner}/${repo} is:pr${more} in:title,body (${chosen.map((i) => i.number).join(" OR ")})`)}`, token).catch(() => null);
    // One search finds them all. Where a short number matches more than a page of them, the open ones matter most, so they're asked for alone.
    let found = await find("");
    if (found && (found.total_count ?? 0) > 100) found = (await find(" -is:merged")) ?? found;
    const items = found?.items ?? [], landed = landedOn(items, `${owner}/${repo}`);
    const older = triedOn(items.filter((p) => p.state !== "open")), fixing = items.filter((p) => p.state === "open");
    let taken = false;
    for (const i of chosen) {
      i.tried = older.get(i.number) ?? i.tried;
      i.landed = landed.get(i.number);
      const prs = fixing.filter((p) => p.number !== i.number && issuesFixedBy(p).includes(i.number)).sort((x, y) => y.number - x.number);
      if (prs[0]) { i.openFix = { number: prs[0].number, url: prs[0].html_url, count: prs.length }; taken = true; }
    }
    if (older.size || landed.size || taken) {
      const again = rank();
      // Somebody is on one of them: the next free issue takes its place. Otherwise the same picks in the same order, now saying it.
      ranked = taken && !one ? again.filter((s) => !isUnread(s) && !unreadable.has(s.issue.number)).slice(0, limit) : ranked.map((s) => again.find((a) => a.issue.number === s.issue.number) ?? s);
    }
  }

  const fits = new Map<number, Fit>();
  if (input.jev && ranked.length) {
    const person = { likes: input.likes ?? "", languages: profile ? Object.entries(profile.languages).sort((a, b) => b[1] - a[1]).map(([l]) => l) : [], merged: profile?.mergedPrTitles ?? [] };
    let why = "";
    await Promise.all(ranked.map((s) => fitOf(input.jev!, s.issue, person).then((f) => { fits.set(s.issue.number, f); }, (e: unknown) => { why = e instanceof JevError ? e.message : "It didn't answer."; })));
    if (!fits.size) notes.push(`No second opinion this time. ${why} The order below is ours.`);
    // What's free still comes first. It only chooses between equals.
    else ranked = ranked.map((s, i) => ({ s, i, v: fits.has(s.issue.number) ? worthOfFit(fits.get(s.issue.number)!) : 0 })).sort((a, b) => Number(b.s.pickable) - Number(a.s.pickable) || b.v - a.v || a.i - b.i).map((x) => x.s);
  }
  ranked = ranked.slice(0, wanted);

  const byName = ranked.map((s) => locateFiles(s.issue, files, undefined, repo));
  const better = ranked.length ? await help.fromCode(owner, repo, branch, ranked.map((s, i) => ({ title: s.issue.title, body: s.issue.body, named: byName[i]! }))) : null;
  if (ranked.length && !better) notes.push("The code itself couldn't be read this time, so files are suggested by name only.");

  // One run spends a fixed number of web searches; a failed search is
  // reported, so an outage is never shown as "nothing found elsewhere".
  const webBudget = help.search?.calls ?? 0;
  let webCalls = 0;
  let webSkipped = 0;
  const webFailures: string[] = [];
  const picks = await Promise.all(
    ranked.map(async (s, i) => {
      const leads = better?.[i] ?? byName[i]!;
      let seenElsewhere: WebHit[] = [];
      const error = s.features.repro.errors.find((e) => !/^Traceback/.test(e));
      if (help.search && error && s.pickable) {
        if (webCalls >= webBudget) {
          webSkipped += 1;
        } else {
          webCalls += 1;
          seenElsewhere = await help.search.run(error).catch((e: unknown) => {
            webFailures.push(e instanceof Error ? e.message : "Web search failed.");
            return [];
          });
        }
      }
      return {
        number: s.issue.number,
        title: s.issue.title,
        url: s.issue.url,
        labels: s.issue.labels,
        score: s.score,
        pickable: s.pickable,
        reasons: s.reasons,
        matters: worthOf(s.issue, s.features.kind).matters,
        wanted: worthOf(s.issue, s.features.kind).short,
        ...(fits.has(s.issue.number) ? { fit: fits.get(s.issue.number)! } : {}),
        leads,
        namedTest: leads[0] ? suggestTestFile(leads[0].path, files) : null,
        guide: buildGuide(s, leads, files, testCommand),
        missing: ["feature", "docs", "try"].includes(s.features.kind) ? [] : s.features.repro.missing,
        stop: stopsIn(s.issue.body, `${owner}/${repo}`, files),
        links: pointsTo(s.issue.body ?? "", `${owner}/${repo}`).slice(0, 3),
        seenElsewhere,
      };
    }),
  );

  if (webFailures.length) {
    notes.push(`Web search failed for ${webFailures.length} pick(s) (${[...new Set(webFailures)].join(" ")}), so "seen elsewhere" is empty there because the search did not run, not because nothing was found.`);
  }
  if (webSkipped) {
    notes.push(`Web search is capped at ${webBudget} call(s) per run; ${webSkipped} pick(s) were not searched.`);
  }

  return {
    repo: `${owner}/${repo}`,
    defaultBranch: branch,
    testCommand,
    profile: profile
      ? {
          login: profile.login,
          languages: Object.entries(profile.languages).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([l]) => l),
          mergedPrCount: profile.mergedPrCount,
        }
      : null,
    considered: issues.length - (one?.state === "closed" ? 1 : 0),
    alreadyBeingFixed: spoken,
    tracker,
    picks,
    all,
    welcome,
    notes,
    readAt,
  };
}
