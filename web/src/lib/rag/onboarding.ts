import type { CoverageKind, DisplayCoverageKind } from "./types";

/** Guided empty-state demos. Keep questions in sync with intents + seed corpus. */
export type DemoRun = {
  id: string;
  question: string;
  kind: CoverageKind;
  audience: "SRE" | "RAG engineer";
  promise: string;
  expect: string;
  primary?: boolean;
};

export const DEMO_RUNS: DemoRun[] = [
  {
    id: "redis-stampede",
    question: "How do you stop a Redis cache stampede?",
    kind: "grounded",
    audience: "SRE",
    promise: "Cited lock and TTL from the Redis runbook. Unrelated Linux notes stay Inspect only.",
    expect: "Grounded · Used: redis-cache · SET NX EX",
    primary: true,
  },
  {
    id: "k8s-incident",
    question: "What caused the Kubernetes pod scheduling failures?",
    kind: "grounded",
    audience: "SRE",
    promise: "Root cause from the incident note, not a generic scheduler lecture.",
    expect: "Grounded · resource fragmentation",
  },
  {
    id: "weather-refuse",
    question: "What's the weather in Tokyo?",
    kind: "refused",
    audience: "RAG engineer",
    promise: "Off-corpus questions are refused because retrieval finds no support, not because a keyword rule fired.",
    expect: "Refused · not in indexed corpus",
  },
];

export const COACH_COPY: Record<DisplayCoverageKind, { title: string; body: string }> = {
  grounded: {
    title: "This answer includes source evidence.",
    body: "Open Lab to compare Used evidence with passages retrieved for inspection. The trace shows whether retrieval or generation ran, or whether an answer was reused from the graph cache.",
  },
  excerpts: {
    title: "These are source excerpts, not a verified complete answer.",
    body: "The passages come from indexed sources. They may omit premises or the requested fact. No model-generated synthesis ran; inspect the sources before drawing a conclusion.",
  },
  general: {
    title: "Not in the indexed corpus.",
    body: "This answer is not supported by the indexed sources. Ask about a document in the selected corpus to check its evidence.",
  },
  refused: {
    title: "The lab refused instead of inventing an answer.",
    body: "Retrieval found no passage that supports an answer, so nothing is cited and nothing was made up.",
  },
  guide: {
    title: "That was help with the console.",
    body: "Ask a question about the selected corpus to inspect retrieval, the evidence it selects, and any citations.",
  },
};
