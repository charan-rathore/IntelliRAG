import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { GraphOutcome } from "@/lib/rag/graphify/schema";
import { cn } from "@/lib/utils";

const OPTIONS: Array<{ id: GraphOutcome; label: string; hint: string }> = [
  { id: "useful", label: "Useful", hint: "The cited sources answered it. They rank higher next time." },
  { id: "dead_end", label: "Not helpful", hint: "Wrong or empty. This answer won’t be reused." },
  { id: "corrected", label: "Suggest a fix", hint: "Tell it what the answer should have been." },
];

export function AnswerFeedback({
  question,
  selected,
  onSubmit,
}: {
  question: string;
  selected?: GraphOutcome | null;
  onSubmit: (outcome: GraphOutcome, correction?: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [correction, setCorrection] = useState("");
  return (
    <div data-tour="tour-feedback" className="contents">
      {OPTIONS.map((o) => (
        <button
          key={o.id}
          type="button"
          title={o.hint}
          aria-pressed={selected === o.id}
          onClick={() => {
            if (o.id === "corrected") setOpen(true);
            else onSubmit(o.id);
          }}
          className={cn("ir-action", selected === o.id && "is-on")}
        >
          {o.label}
        </button>
      ))}
      {open && (
        <form
          className="mt-2 flex basis-full flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit("corrected", correction.trim() || undefined);
            setOpen(false);
          }}
        >
          <label className="text-xs text-muted" htmlFor={`fix-${question.slice(0, 12)}`}>
            What should the answer have been?
          </label>
          <textarea
            id={`fix-${question.slice(0, 12)}`}
            value={correction}
            onChange={(e) => setCorrection(e.target.value)}
            rows={3}
            className="w-full rounded-md border border-border bg-surface px-3 py-2 text-sm text-fg outline-none"
          />
          <Button type="submit" size="sm" disabled={!correction.trim()}>
            Save correction
          </Button>
        </form>
      )}
    </div>
  );
}
