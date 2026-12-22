/** Reads the committed eval runs buildEvals needs (Node only: scripts and tests). */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { EvalInputs } from "./landing-evals";

const REPO = "https://github.com/charan-rathore/IntelliRAG/blob/main/eval";

export function readEvalInputs(evalDir: string): EvalInputs {
  const json = (p: string) => JSON.parse(readFileSync(resolve(evalDir, p), "utf8"));
  return {
    issues: json("github-issues/results.json"),
    evidenceDistractors: json("repo-support/runs/2026-11-18T04-14-26-000Z-distractors/results.json"),
    evidenceClean: json("repo-support/runs/2026-11-18T04-14-26-000Z/results.json"),
    conversations: json("conversations/runs/clean/results.json"),
    cosqa: json("code-search/cosqa-per-query.json"),
    refusals: json("refusals/results.json"),
    links: {
      githubIssues: `${REPO}/github-issues/README.md`,
      refusals: `${REPO}/refusals/README.md`,
      repoSupport: `${REPO}/repo-support/README.md`,
      conversations: `${REPO}/conversations/README.md`,
      codeSearch: `${REPO}/code-search/README.md`,
    },
  };
}
