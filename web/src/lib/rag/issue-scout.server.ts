/**
 * Fetches what Issue Scout ranks: a repository's open issues, its language mix
 * and file tree, and (optionally) a contributor's public profile. All of it is
 * public GitHub data; GITHUB_TOKEN only raises the rate limit.
 */
import { githubApi, resolveDefaultBranch } from "./github";
import {
  buildGuide,
  locateFiles,
  rankIssues,
  type ContributorProfile,
  type GuideStep,
  type FileLead,
  type ScoutIssue,
} from "./issue-scout";
import { tavilyKey, tavilySearch, type WebHit } from "./tavily.server";

const MAX_ISSUES = 60;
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

export type ScoutResult = {
  repo: string;
  defaultBranch: string;
  testCommand: string | null;
  profile: { login: string; languages: string[]; mergedPrCount: number } | null;
  considered: number;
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

  const branch = await resolveDefaultBranch(owner, repo, token);
  const [rawIssues, repoLanguages, tree] = await Promise.all([
    githubApi<RawIssue[]>(`/repos/${owner}/${repo}/issues?state=open&per_page=${MAX_ISSUES}&sort=updated`, token),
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

  const issues = rawIssues.filter((i) => !i.pull_request).map(toScoutIssue);
  // First pass without comments, then read the threads of the front-runners to
  // catch "I'm working on this" and "fixed by #123", and rank again.
  const first = rankIssues(issues, profile, repoLanguages);
  const front = first.slice(0, COMMENT_FETCH).filter((s) => s.issue.comments > 0);
  await Promise.all(
    front.map(async (s) => {
      const comments = await githubApi<Array<{ body?: string }>>(
        `/repos/${owner}/${repo}/issues/${s.issue.number}/comments?per_page=30`,
        token,
      ).catch(() => []);
      s.issue.commentBodies = comments.map((c) => c.body ?? "");
    }),
  );
  const ranked = rankIssues(issues, profile, repoLanguages).slice(0, limit);

  const key = tavilyKey(input.env ?? process.env);
  const picks = await Promise.all(
    ranked.map(async (s) => {
      const leads = locateFiles(s.issue, files);
      let seenElsewhere: WebHit[] = [];
      const error = s.features.repro.errors.find((e) => !/^Traceback/.test(e));
      if (key && error && s.pickable) {
        seenElsewhere = await tavilySearch(`"${error.slice(0, 160)}" ${repo}`, key, { maxResults: 3 }).catch(() => []);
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
    picks,
    notes,
  };
}
