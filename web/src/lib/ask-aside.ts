import type { Answer, Library } from "./ask-repo";

/**
 * Asking, off the page's own thread. Four hundred docs take a second or two to
 * go through the first time, and on the page's thread nothing else moves
 * meanwhile, typing included. Where a worker can't be had, it's asked on the page.
 */
type Reply = { n: number; answer?: Answer; failed?: string };
type Desk = Pick<Worker, "postMessage" | "terminate"> & { onmessage: ((e: MessageEvent<Reply>) => void) | null; onerror: ((e: ErrorEvent) => void) | null };
const waiting = new Map<number, (answer: Answer | null) => void>();
let desk: Desk | null | undefined, holds: Library | null = null, n = 0;

function giveUp() { desk?.terminate(); desk = null; holds = null; for (const done of waiting.values()) done(null); waiting.clear(); }
function open(make: () => Desk): Desk | null {
  if (desk !== undefined) return desk;
  try { desk = make(); } catch { return (desk = null); }
  desk.onmessage = (e) => { waiting.get(e.data.n)?.(e.data.answer ?? null); waiting.delete(e.data.n); };
  desk.onerror = giveUp;
  return desk;
}
const worker = (): Desk => new Worker(new URL("./ask.worker.ts", import.meta.url), { type: "module" });

export async function askAside(lib: Library, question: string, make = worker): Promise<Answer> {
  const at = open(make);
  const said = at && (await new Promise<Answer | null>((done) => {
    const id = ++n; waiting.set(id, done);
    try { at.postMessage({ n: id, question, ...(holds === lib ? {} : { lib }) }); holds = lib; } catch { giveUp(); }
  }));
  return said ?? (await import("./ask-repo")).askRepo(lib, question);
}
/** Goes through the docs while the question is still being typed. */
export const readAhead = (lib: Library): void => { void askAside(lib, "where does it say how to begin?").catch(() => undefined); };
/** For tests: as if the page had just opened. */
export const forget = (): void => { giveUp(); desk = undefined; };
