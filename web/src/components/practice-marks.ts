import { useEffect, useState } from "react";
import { readMarks, type Mark, type Marks } from "@/lib/practice/rows";

const KEPT = "intellirag.practice";

/** Which bugs you have done, kept in this browser only. */
export function usePractice() {
  const [marks, setMarks] = useState<Marks>({});
  useEffect(() => { try { setMarks(readMarks(window.localStorage.getItem(KEPT))); } catch { /* private window: start fresh */ } }, []);
  const keep = (id: string, mark: Mark | null) => setMarks((all) => {
    const { [id]: _, ...rest } = all, next = mark ? { ...rest, [id]: mark } : rest;
    try { window.localStorage.setItem(KEPT, JSON.stringify(next)); } catch { /* lasts as long as the page */ }
    return next;
  });
  return { marks, keep };
}
