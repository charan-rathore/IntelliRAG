import { useCallback, useEffect, useRef, useState } from "react";

/** The issues someone is working on, and how far along each is. Kept in their browser and nowhere else. */
export const STAGES = ["Picked", "Reproduced", "Fixed", "PR open", "Merged"] as const;
export type Kept = { repo: string; number: number; title: string; stage: number };
const KEY = "intellirag.kept-issues", TOLD = "intellirag:kept";
const same = (a: Pick<Kept, "repo" | "number">, b: Pick<Kept, "repo" | "number">) => a.repo === b.repo && a.number === b.number;

function load(): Kept[] {
  try {
    const all = JSON.parse(window.localStorage.getItem(KEY) ?? "[]") as Kept[];
    return Array.isArray(all) ? all.filter((k) => k && typeof k.repo === "string" && Number.isInteger(k.number) && typeof k.title === "string").map((k) => ({ ...k, stage: Math.max(0, Math.min(STAGES.length - 1, Number(k.stage) || 0)) })).slice(0, 50) : [];
  } catch { return []; }
}

export function useKept() {
  const [kept, set] = useState<Kept[]>([]);
  useEffect(() => { const read = () => set(load()); read(); window.addEventListener(TOLD, read); window.addEventListener("storage", read); return () => { window.removeEventListener(TOLD, read); window.removeEventListener("storage", read); }; }, []);
  const now = useRef(kept); now.current = kept;
  const save = useCallback((change: (all: Kept[]) => Kept[]) => {
    const next = change(now.current); now.current = next; set(next);
    // Everything else on the page that shows the list hears about it. In a private window it lasts as long as the page.
    try { window.localStorage.setItem(KEY, JSON.stringify(next)); window.dispatchEvent(new Event(TOLD)); } catch { /* not kept */ }
  }, []);
  return {
    kept,
    has: (k: Pick<Kept, "repo" | "number">) => kept.some((x) => same(x, k)),
    keep: (k: Omit<Kept, "stage">) => save((all) => (all.some((x) => same(x, k)) ? all : [{ ...k, stage: 0 }, ...all])),
    drop: (k: Pick<Kept, "repo" | "number">) => save((all) => all.filter((x) => !same(x, k))),
    move: (k: Pick<Kept, "repo" | "number">, stage: number) => save((all) => all.map((x) => (same(x, k) ? { ...x, stage } : x))),
  };
}
