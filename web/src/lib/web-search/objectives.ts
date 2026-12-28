import type { WebQuery } from "./types";

/** The two searches the site makes. Each says what it is for, because that decides what ranks first. */

/** The docs were read and don't answer this. */
export function unansweredQuestion(repo: string, question: string): WebQuery {
  return {
    query: `${question} (${repo} on GitHub)`,
    objective:
      `Someone asked this about the open source project ${repo}, and its own docs don't answer it. ` +
      "Rank first what its maintainers wrote (issues, discussions, release notes, blog posts), then recent answers about this exact project. " +
      "Exclude other projects with a similar name and general tutorials. " +
      "Pull the sentence that answers it and the version it applies to.",
    limit: 4,
    project: repo,
  };
}

/** An issue reports this error message. */
export function errorSeenBefore(repo: string, error: string): WebQuery {
  return {
    query: `"${error.slice(0, 160)}" ${repo.split("/").pop()}`,
    objective:
      `An issue in the open source project ${repo} reports this error. Find where else it was reported or explained. ` +
      "Rank first issues, pull requests and changelogs of this project and the libraries it uses. " +
      "Exclude pages that only list error messages. " +
      "Pull the cause and the version that fixed it.",
    limit: 3,
    exact: true,
  };
}
