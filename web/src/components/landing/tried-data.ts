/**
 * Negative results, copied from the write-ups they link to.
 * landing-tried.test.ts fails if a figure here stops appearing there.
 */
const FILE = "https://github.com/charan-rathore/IntelliRAG/blob/main/";
const tried = (idea: string, why: string, metric: string, before: number, after: number, now: string, doc: string) => ({ idea, why, metric, before, after, now, doc, source: FILE + doc });

export const TRIED = [
  tried("Learn from past bug fixes", "When a new report comes in, borrow the files that fixed similar old ones. Real issues turned out to be mostly new problems.", "Right file ranked first, %", 44.7, 38.2, "Off, until replaying its own history shows a gain on at least 20 cases.", "eval/github-issues/README.md"),
  tried("Add past questions to the passage", "Store the questions people asked next to the passage that answered them. Popular passages started matching everything.", "Evidence found, with distractors, %", 85.7, 52.4, "Rebuilt: an old question only counts when it resembles yours.", "eval/learning/README.md"),
  tried("Cut the source into smaller pieces", "256 tokens instead of 512 looks sharper on single questions, and loses the thread on follow-ups.", "Follow-up questions, %", 76.9, 66.7, "Off. Passages stay at 512 tokens.", "eval/repo-support/README.md"),
  tried("Give every embedder the usual prefixes", "Models expect different labels in front of the text. One model got another's, and ranked far worse.", "Code search, MRR@10", 75.33, 61.02, "Each model now gets only what its own card asks for.", "docs/benchmarks/embedder-bakeoff.md"),
];
