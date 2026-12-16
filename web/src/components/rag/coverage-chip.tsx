import type { DisplayCoverageKind } from "@/lib/rag/types";
import { cn } from "@/lib/utils";

const COPY: Record<DisplayCoverageKind, { label: string; hint: string; tone: string }> = {
  grounded: {
    label: "Cited answer",
    hint: "Every sentence points at a passage in the source",
    tone: "text-good border-good/30",
  },
  excerpts: {
    label: "Closest passages",
    hint: "No model on this host, so these are the passages quoted as-is. They may not fully answer the question.",
    tone: "text-muted border-border",
  },
  general: {
    label: "General answer",
    hint: "Not from the source",
    tone: "text-warn border-warn/30",
  },
  refused: {
    label: "Not in the source",
    hint: "Nothing in the source cleared the evidence gate, so nothing is claimed",
    tone: "text-bad border-bad/30",
  },
  guide: {
    label: "Guide",
    hint: "Console help, not a retrieved answer",
    tone: "text-muted border-border",
  },
};

export function CoverageChip({ kind }: { kind: DisplayCoverageKind }) {
  const copy = COPY[kind];
  return (
    <span
      title={copy.hint}
      className={cn(
        "ir-chip",
        copy.tone,
      )}
    >
      {copy.label}
    </span>
  );
}
