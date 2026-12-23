/**
 * Fetches what Issue Scout ranks: a repository's open issues, its language mix
 * and file tree, and (optionally) a contributor's public profile. All of it is
 * public GitHub data; GITHUB_TOKEN only raises the rate limit.
 */
import { GithubApiError, githubApi, resolveDefaultBranch } from "./github";
import {
  type ScoredIssue,
  buildGuide,
  FRIENDLY_LABEL,
  issuesFixedBy,
  leadsFromCode,
  locateFiles,
  rankIssues,
  type ContributorProfile,
  type GuideStep,
  type FileLead,
  type ScoutIssue,
} from "./issue-scout";
import { repoDefinitions } from "./repo-definitions.server";
import { tavilyCallsPerRun, tavilyKey, tavilySearch, type WebHit } from "./tavily.server";

/** Pages of 100, newest activity first. GitHub lists issues and pull requests together, so one read finds both. */
const PAGES = 3;
const COMMENT_FETCH = 8;
const MAX_TREE_FILES = 20_000;

type RawIssue = {
  number: number;
  title: string;
  body: string | null;
  html_url: string;
  labels: Array<string | { name?: string }>;
  comments: number;
  created_at: string;
  updated_at: string;
  assignees?: Array<{ login: string }>;
  user?: { login: string };
  pull_request?: unknown;
};

const NAME = /^[A-Za-z0-9](?:[A-Za-z0-9._-]{0,98})$/;

export function parseRepoInput(input: string): { owner: string; repo: string } | null {
  const trimmed = input.trim().replace(/\/+$/, "").replace(/\.git$/, "");
  const m = trimmed.match(/^(?:https?:\/\/github\.com\/)?([^/\s]+)\/([^/\s#?]+)/i);
  if (!m || !NAME.test(m[1]!) || !NAME.test(m[2]!)) return null;
  return { owner: m[1]!, repo: m[2]! };
}

export function toScoutIssue(raw: RawIssue): ScoutIssue {
  return {
    number: raw.number,
    title: raw.title,
    body: raw.body,
    url: raw.html_url,
    labels: raw.labels.map((l) => (typeof l === "string" ? l : (l.name ?? ""))).filter(Boolean),
    comments: raw.comments,
    createdAt: raw.created_at,
    updatedAt: raw.updated_at,
    assignees: (raw.assignees ?? []).map((a) => a.login),
    author: raw.user?.login ?? "",
  };
}

/** The usual test command, from which build files exist. Null when unclear. */
export function guessTestCommand(files: string[], packageJson: { scripts?: Record<string, string> } | null): string | null {
  const has = (f: string) => files.includes(f);
  if (packageJson?.scripts?.test && !/no test specified/.test(packageJson.scripts.test)) {
    return has("pnpm-lock.yaml") ? "pnpm test" : has("yarn.lock") ? "yarn test" : "npm test";
  }
  if (has("Cargo.toml")) return "cargo test";
  if (has("go.mod")) return "go test ./...";
  if (has("pyproject.toml") || has("setup.py") || has("pytest.ini") || has("tox.ini")) {
    return files.some((f) => /(^|\/)(test_[^/]+|[^/]+_test)\.py$/.test(f)) ? "pytest" : null;
  }
  if (has("pom.xml")) return "mvn test";
  if (has("build.gradle") || has("build.gradle.kts")) return "./gradlew test";
  if (has("Gemfile") && files.some((f) => f.startsWith("spec/"))) return "bundle exec rspec";
  return null;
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
  const add = (list: RawIssue[]) => { for (const i of list) if (!found.has(i.number)) found.set(i.number, i); };
  for (let page = 1; page <= PAGES; page += 1) {
    const list = await githubApi<RawIssue[]>(`${base}/issues?state=open&per_page=100&sort=updated&page=${page}`, token).catch((e) => { if (page === 1) throw e; return null; });
    if (!list) { notes.push("GitHub stopped answering part way, so only the most recently active issues were read."); break; }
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

export type ScoutResult = {
  repo: string;
  defaultBranch: string;
  testCommand: string | null;
  profile: { login: string; languages: string[]; mergedPrCount: number } | null;
  considered: number;
  /** Open issues left out of the running because a pull request for them is already open. */
  alreadyBeingFixed: number;
  picks: Array<{
    number: number;
    title: string;
    url: string;
    labels: string[];
    score: number;
    pickable: boolean;
    reasons: Array<{ sign: "+" | "-"; text: string }>;
    leads: FileLead[];
    guide: GuideStep[];
    missing: string[];
    /** Web results for the issue's error message. Not evidence; leads to read. */
    seenElsewhere: WebHit[];
  }>;
  notes: string[];
};

export async function scoutRepository(input: {
  repo: string;
  user?: string | null;
  first?: boolean;
  limit?: number;
  token?: string;
  env?: Record<string, string | undefined>;
}): Promise<ScoutResult> {
  const target = parseRepoInput(input.repo);
  if (!target) throw new Error("Give a repository as owner/name or a github.com URL.");
  const { owner, repo } = target;
  const token = input.token;
  const notes: string[] = [];
  const limit = Math.max(1, Math.min(10, input.limit ?? 5));

  // A deployment token may be able to read private repositories. Issue titles, bodies and comment threads from one
  // must never leave through an unauthenticated route, so the repository is checked before anything is read from it.
  // A private repository answers as if it did not exist, which is also what GitHub does for a token without access.
  const visibility = await githubApi<{ private?: boolean; visibility?: string }>(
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

  const branch = await resolveDefaultBranch(owner, repo, token);
  const [rawIssues, repoLanguages, tree] = await Promise.all([
    readOpen(owner, repo, token, notes),
    githubApi<Record<string, number>>(`/repos/${owner}/${repo}/languages`, token).catch(() => ({})),
    githubApi<{ tree: Array<{ path: string; type: string }>; truncated?: boolean }>(
      `/repos/${owner}/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
      token,
    ).catch(() => ({ tree: [], truncated: true })),
  ]);
  const files = tree.tree.filter((e) => e.type === "blob").map((e) => e.path).slice(0, MAX_TREE_FILES);
  if (tree.truncated) notes.push("GitHub truncated the file tree, so some file leads may be missing.");

  let packageJson: { scripts?: Record<string, string> } | null = null;
  if (files.includes("package.json")) {
    packageJson = await githubApi<{ content?: string }>(`/repos/${owner}/${repo}/contents/package.json?ref=${encodeURIComponent(branch)}`, token)
      .then((r) => (r.content ? JSON.parse(Buffer.from(r.content, "base64").toString("utf8")) : null))
      .catch(() => null);
  }
  const testCommand = guessTestCommand(files, packageJson);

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
  const issues = rawIssues.filter((i) => !i.pull_request).map(toScoutIssue).map((i) => ({ ...i, openFix: fixes.get(i.number) }));
  const spoken = issues.filter((i) => i.openFix).length;
  // First pass without comments, then read the threads of the front-runners to
  // catch "I'm working on this" and "fixed by #123", and rank again.
  const first = rankIssues(issues, profile, repoLanguages, undefined, input.first);
  // A thread that could not be fetched stays unread (undefined), never "read and empty", so a claimed or already-fixed
  // issue can't pass as open because GitHub hiccuped.
  const unreadable = new Set<number>();
  const readComments = async (s: ScoredIssue) => {
    const comments = await githubApi<Array<{ body?: string }>>(
      `/repos/${owner}/${repo}/issues/${s.issue.number}/comments?per_page=30`,
      token,
    ).catch(() => null);
    if (comments) s.issue.commentBodies = comments.map((c) => c.body ?? "");
    else unreadable.add(s.issue.number);
  };
  const isUnread = (s: ScoredIssue) =>
    s.issue.comments > 0 && s.issue.commentBodies === undefined;
  const front = first.slice(0, COMMENT_FETCH).filter((s) => s.issue.comments > 0);
  await Promise.all(front.map(readComments));
  // Whatever a pick is ranked on has to have been read: a second ranking can promote an issue whose thread was never
  // fetched, so read the threads of the picks it selects and rank again until the returned picks are all checked.
  // Every pass reads at least one new thread or stops, so this ends within issues.length passes.
  let ranked = rankIssues(issues, profile, repoLanguages, undefined, input.first);
  for (;;) {
    const unchecked = ranked
      .filter((s) => !unreadable.has(s.issue.number))
      .slice(0, limit)
      .filter(isUnread);
    if (!unchecked.length) break;
    await Promise.all(unchecked.map((s) => readComments(s)));
    ranked = rankIssues(issues, profile, repoLanguages, undefined, input.first);
  }
  // Nothing is returned on a thread that was never read.
  ranked = ranked.filter((s) => !isUnread(s)).slice(0, limit);
  if (unreadable.size) {
    notes.push(`Couldn't read the comments on ${unreadable.size} issue(s), so they were left out of the picks.`);
  }

  const code = ranked.length ? await repoDefinitions(owner, repo, branch) : null;
  if (ranked.length && !code) notes.push("The code itself couldn't be read this time, so files are suggested by name only.");

  const runEnv = input.env ?? process.env;
  const key = tavilyKey(runEnv);
  // One run spends at most this many Tavily searches; a failed search is
  // reported, so an outage is never shown as "nothing found elsewhere".
  const webBudget = tavilyCallsPerRun(runEnv);
  let webCalls = 0;
  let webSkipped = 0;
  const webFailures: string[] = [];
  const picks = await Promise.all(
    ranked.map(async (s) => {
      const named = locateFiles(s.issue, files), leads = code ? leadsFromCode(s.issue, named, code) : named;
      let seenElsewhere: WebHit[] = [];
      const error = s.features.repro.errors.find((e) => !/^Traceback/.test(e));
      if (key && error && s.pickable) {
        if (webCalls >= webBudget) {
          webSkipped += 1;
        } else {
          webCalls += 1;
          seenElsewhere = await tavilySearch(`"${error.slice(0, 160)}" ${repo}`, key, { maxResults: 3 }).catch((e: unknown) => {
            webFailures.push(e instanceof Error ? e.message : "Tavily search failed.");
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
        leads,
        guide: buildGuide(s, leads, files, testCommand),
        missing: s.features.repro.missing,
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
    considered: issues.length,
    alreadyBeingFixed: spoken,
    picks,
    notes,
  };
}

/**
 * The `/api/issues` handler, kept here so it can be tested without the router.
 *
 * The route is unauthenticated and uses the deployment's token, so it answers only for public repositories and its
 * response is never publicly cacheable.
 */
export async function handleIssuesRequest(
  request: Request,
  env: Record<string, string | undefined> = process.env,
): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const repo = (params.get("repo") ?? "").slice(0, 200);
  if (!repo) {
    return Response.json(
      { error: "Pass repo, as owner/name or a github.com URL." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
  const user = params.get("user")?.slice(0, 40) || null;
  const limit = Math.max(1, Math.min(10, Number(params.get("limit")) || 5));
  try {
    const result = await scoutRepository({
      repo,
      user,
      first: params.get("first") === "1",
      limit,
      token: env.GITHUB_TOKEN?.trim() || undefined,
      env,
    });
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof GithubApiError) {
      const message =
        error.status === 404
          ? "That repository doesn't exist or isn't public."
          : error.status === 403 || error.status === 429
            ? "GitHub's rate limit was hit. Try again in a few minutes."
            : `GitHub returned HTTP ${error.status}.`;
      return Response.json(
        { error: message },
        { status: error.status === 404 ? 404 : 502, headers: { "Cache-Control": "no-store" } },
      );
    }
    return Response.json(
      { error: error instanceof Error ? error.message : "Issue Scout failed." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
}
