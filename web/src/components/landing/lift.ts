/** The green mark finds the line first; then the line goes. */
const WAIT = 150;
const EASE = "cubic-bezier(0.3, 0, 0.1, 1)";

/**
 * The answer is the line, so it leaves the file as the line and lands as the
 * answer. The lines around it are pushed aside and settle, less the further
 * away they are. Nothing here changes layout: turn it off and the page is the same.
 */
export function liftLine(card: HTMLElement) {
  const line = card.querySelector<HTMLElement>(".ask-file li[data-hit]"), words = line?.querySelector<HTMLElement>("span"), answer = card.querySelector<HTMLElement>(".ask-a");
  if (!line || !words || !answer || !answer.animate) return;
  const a = words.getBoundingClientRect(), b = answer.getBoundingClientRect();
  if (!a.height || !b.height) return;
  const size = (el: Element) => parseFloat(getComputedStyle(el).fontSize), s = size(words) / size(answer);
  const from = `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(${s})`;
  answer.animate([{ transform: from, opacity: 0, offset: 0 }, { transform: from, opacity: 1, offset: 0.16 }, { transform: "none", opacity: 1, offset: 1 }], { duration: 540, delay: WAIT, easing: EASE, fill: "backwards" });
  words.animate([{ opacity: 1 }, { opacity: 0.12, offset: 0.14 }, { opacity: 0.12, offset: 0.45 }, { opacity: 1 }], { duration: 700, delay: WAIT });

  const rows = [...line.parentElement!.children] as HTMLElement[], at = rows.indexOf(line);
  rows.forEach((row, i) => {
    const far = i - at;
    if (!far) return;
    const push = Math.sign(far) * 7 / Math.abs(far);
    row.animate([{ transform: "none" }, { transform: `translateY(${push}px)`, offset: 0.28, easing: "cubic-bezier(0.34, 1.4, 0.64, 1)" }, { transform: "none" }], { duration: 520, delay: WAIT + Math.abs(far) * 22, easing: "ease-out" });
  });
}
