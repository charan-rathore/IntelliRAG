import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Ellipsis } from "lucide-react";
import { cn } from "@/lib/utils";

export type MoreItem =
  | { kind: "button"; label: string; hint?: string; onSelect: () => void; className?: string }
  | { kind: "link"; label: string; hint?: string; href: string; className?: string }
  | { kind: "separator" };

/**
 * Everything that isn't asking, reading an answer or checking its sources
 * lives here: secondary views, the tour, the docs. One button, one list,
 * closes on Escape, outside click, or after a choice.
 */
export function MoreMenu({ items, label = "More", tour }: { items: MoreItem[]; label?: string; tour?: string }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const row = (content: ReactNode, hint?: string) => (
    <>
      <span>{content}</span>
      {hint ? <span className="text-xs text-subtle">{hint}</span> : null}
    </>
  );

  return (
    <div ref={rootRef} className="relative" data-tour={tour}>
      <button
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((v) => !v)}
        className="ir-iconbtn"
      >
        <Ellipsis className="size-4" aria-hidden />
      </button>
      {open && (
        <div id={listId} role="menu" className="ir-menu">
          {items.map((item, i) =>
            item.kind === "separator" ? (
              <div key={`sep-${i}`} role="separator" className="ir-menu-sep" />
            ) : item.kind === "link" ? (
              <a key={item.label} role="menuitem" href={item.href} className={cn("ir-menu-item", item.className)}>
                {row(item.label, item.hint)}
              </a>
            ) : (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                className={cn("ir-menu-item", item.className)}
                onClick={() => {
                  setOpen(false);
                  item.onSelect();
                }}
              >
                {row(item.label, item.hint)}
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );
}
