/**
 * The landing's worked example: one real bug report, run through the product's
 * own Issue Scout (rag/issue-scout.ts), next to the fix that was later merged.
 *
 * Nothing is written by hand. The report, the file list and the fix are the
 * public originals (fixtures/pytest-8317.json); what the scout says about them
 * is computed here, and scripts/landing-issue.ts freezes it for the page.
 * Every mark on the report is found by searching for the exact text a step
 * used, so a mark can't point at something the step didn't read.
 */
import { extractRepro, locateFiles, suggestTestFile, type FileLead, type ScoutIssue } from "./rag/issue-scout";

export type IssueFixture = {
  issue: ScoutIssue;
  files: string[];
  fix: { pr: number; url: string; mergedAt: string; changed: Array<{ path: string; added: number; removed: number }>; hunk: string[] };
};
export type TrailStep = "read" | "reproduce" | "locate" | "test" | "compare";
/** A piece of a line: `marks` names the steps that used exactly this text. */
export type Piece = { text: string; marks: TrailStep[] };
export type ReportBlock = { kind: "prose" | "code"; lines: Piece[][] };
export type IssueTrail = {
  number: number; title: Piece[]; url: string; author: string; opened: string; labels: string[];
  report: ReportBlock[];
  error: string; environment: string[]; missing: string[]; commands: string[];
  leads: FileLead[]; testFile: string | null; filesSearched: number;
  fix: IssueFixture["fix"];
};

type Mark = { text: string; step: TrailStep };

/** Cut a line at every marked text, keeping the order and every character. */
export function markLine(line: string, marks: Mark[]): Piece[] {
  const cuts = new Set([0, line.length]);
  const spans = marks.flatMap(({ text, step }) => {
    const at = text ? line.indexOf(text) : -1;
    if (at < 0) return [];
    cuts.add(at).add(at + text.length);
    return [{ from: at, to: at + text.length, step }];
  });
  const points = [...cuts].sort((a, b) => a - b);
  return points.slice(1).map((to, i) => {
    const from = points[i]!;
    return { text: line.slice(from, to), marks: [...new Set(spans.filter((s) => s.from <= from && s.to >= to).map((s) => s.step))] };
  }).filter((p) => p.text);
}

export function buildIssueTrail({ issue, files, fix }: IssueFixture): IssueTrail {
  const repro = extractRepro(issue.body);
  const leads = locateFiles(issue, files);
  const lead = leads[0];
  if (!lead || !repro.codeBlocks[0] || !repro.errors[0]) throw new Error("The example no longer shows what the page says it shows.");
  const commands = repro.codeBlocks[0].split("\n");
  // A lead by file name rests on one word of the title: mark that word.
  const word = lead.why.match(/shares "([^"]+)"/)?.[1] ?? "";
  const marks: Mark[] = [
    { text: repro.errors[0], step: "read" },
    ...repro.environment.map((text) => ({ text, step: "read" as const })),
  ];
  const report: ReportBlock[] = [];
  const body = (issue.body ?? "").replace(/\r\n/g, "\n").trim();
  body.split(/(```[^\n]*\n[\s\S]*?```)/).forEach((part) => {
    if (part.startsWith("```")) {
      const text = part.replace(/^```[^\n]*\n/, "").replace(/\n?```$/, "");
      const isRepro = text.trim() === repro.codeBlocks[0];
      report.push({ kind: "code", lines: text.split("\n").map((l) => markLine(l, isRepro ? commands.map((c) => ({ text: c, step: "reproduce" as const })) : marks)) });
    } else {
      const lines = part.split("\n").map((l) => l.trim()).filter(Boolean);
      // Backticks are Markdown's, not the reporter's words.
      if (lines.length) report.push({ kind: "prose", lines: lines.map((l) => markLine(l.replaceAll("`", ""), marks)) });
    }
  });
  return {
    number: issue.number, url: issue.url, author: issue.author, opened: issue.createdAt.slice(0, 10), labels: issue.labels,
    title: markLine(issue.title, [{ text: word, step: "locate" }]),
    report, error: repro.errors[0], environment: repro.environment, missing: repro.missing, commands,
    leads, testFile: suggestTestFile(lead.path, files), filesSearched: files.length, fix,
  };
}
