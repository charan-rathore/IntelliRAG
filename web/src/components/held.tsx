import { useEffect, useRef } from "react";

/**
 * The logo's brackets, holding whatever you point at in the box around it.
 * `of` picks the things that can be held, `on` the part of one to hug, and
 * `rest` what to hold when nobody is pointing. A mouse gets the glide; the
 * keyboard doesn't, because someone pressing Tab ten times is in a hurry.
 */
export function Held({ of, on, rest }: { of: string; on?: string; rest?: string }) {
  const me = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = me.current!, box = el.parentElement!;
    let now: Element | null = null;
    const hold = (item: Element | null, still = false) => {
      now = item;
      if (!item) { delete el.dataset.on; return; }
      const a = box.getBoundingClientRect(), b = ((on && item.querySelector(on)) || item).getBoundingClientRect();
      if (still || el.dataset.on === undefined) el.dataset.still = "";
      el.style.transform = `translate(${b.left - a.left - box.clientLeft + box.scrollLeft}px, ${b.top - a.top - box.clientTop + box.scrollTop}px)`;
      el.style.width = `${b.width}px`; el.style.height = `${b.height}px`;
      void el.offsetWidth; delete el.dataset.still; el.dataset.on = "";
    };
    const home = () => hold(rest ? box.querySelector(rest) : null);
    const find = (e: Event) => { const it = (e.target as Element).closest?.(of); return it && box.contains(it) ? it : null; };
    const over = (e: PointerEvent) => { if (e.pointerType === "touch") return; const it = find(e); if (it && it !== now) hold(it); };
    const focus = (e: Event) => { const it = find(e); if (it?.matches(":focus-visible")) hold(it, true); };
    const down = (e: PointerEvent) => { if (e.pointerType !== "touch" && find(e)) el.dataset.down = ""; }, up = () => { delete el.dataset.down; };
    home();
    const ro = new ResizeObserver(() => { if (now?.isConnected) hold(now, true); else home(); }); ro.observe(box);
    box.addEventListener("pointerover", over); box.addEventListener("focusin", focus); box.addEventListener("pointerleave", home); box.addEventListener("focusout", home);
    box.addEventListener("pointerdown", down); window.addEventListener("pointerup", up);
    return () => {
      ro.disconnect(); window.removeEventListener("pointerup", up);
      box.removeEventListener("pointerover", over); box.removeEventListener("focusin", focus); box.removeEventListener("pointerleave", home); box.removeEventListener("focusout", home); box.removeEventListener("pointerdown", down);
    };
  }, [of, on, rest]);
  return <i ref={me} className="held" aria-hidden="true" />;
}
