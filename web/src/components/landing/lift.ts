/** The green mark finds the line first; then the line goes. */
const WAIT = 150;
const EASE = "cubic-bezier(0.3, 0, 0.1, 1)";

const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * The answer is the line, so it leaves the file as the line and lands as the
 * answer. The lines around it are pushed aside and settle, less the further
 * away they are. Nothing here changes layout: turn it off and the page is the same.
 * False when it stayed still, because the reader asked for that or the line isn't on screen.
 */
export function liftLine(line: HTMLElement | null, answer: HTMLElement | null): boolean {
  const words = line?.querySelector<HTMLElement>("span");
  if (!line || !words || !answer?.animate || calm()) return false;
  const a = words.getBoundingClientRect(), b = answer.getBoundingClientRect();
  if (!a.height || !b.height || a.top > window.innerHeight || a.bottom < 0) return false;
  const size = (el: Element) => parseFloat(getComputedStyle(el).fontSize), s = size(words) / size(answer);
  const from = `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(${s})`;
  // The two panes clip what leaves them, so a copy makes the trip above both and the real answer takes over where it lands.
  const copy = answer.cloneNode(true) as HTMLElement, host = line.closest<HTMLElement>(".ask, .desk") ?? document.body;
  copy.setAttribute("aria-hidden", "true");
  Object.assign(copy.style, { position: "fixed", zIndex: "2", margin: "0", left: "0", top: "0", width: `${b.width}px`, pointerEvents: "none", background: "none", transformOrigin: "0 0" });
  host.append(copy);
  const at0 = copy.getBoundingClientRect();
  Object.assign(copy.style, { left: `${b.left - at0.left}px`, top: `${b.top - at0.top}px` });
  const trip = copy.animate([{ transform: from, opacity: 0, offset: 0 }, { transform: from, opacity: 1, offset: 0.16 }, { transform: "none", opacity: 1, offset: 1 }], { duration: 540, delay: WAIT, easing: EASE, fill: "both" });
  answer.animate([{ opacity: 0 }, { opacity: 0 }], { duration: WAIT + 540 });
  trip.onfinish = trip.oncancel = () => copy.remove();
  words.animate([{ opacity: 1 }, { opacity: 0.12, offset: 0.14 }, { opacity: 0.12, offset: 0.45 }, { opacity: 1 }], { duration: 700, delay: WAIT });

  const rows = [...line.parentElement!.children] as HTMLElement[], at = rows.indexOf(line);
  rows.slice(Math.max(0, at - 9), at + 10).forEach((row) => {
    const far = rows.indexOf(row) - at;
    if (!far) return;
    const push = Math.sign(far) * 7 / Math.abs(far);
    row.animate([{ transform: "none" }, { transform: `translateY(${push}px)`, offset: 0.28, easing: "cubic-bezier(0.34, 1.4, 0.64, 1)" }, { transform: "none" }], { duration: 520, delay: WAIT + Math.abs(far) * 22, easing: "ease-out" });
  });
  return true;
}
