/**
 * Enough for everybody. One visitor, or one script, can't use up what the rest came for.
 *
 * Kept in memory: Vercel sends many visitors to one instance, so it sees most of what an address does, and there is
 * no store to pay for or to leak. It holds an address for a minute and writes it nowhere.
 */
const MINUTE = 60_000, MOST_KEPT = 5_000;
/** A whole classroom can share one address, and so do ChatGPT and Claude when they call /mcp, so these are generous. */
export const PER_MINUTE = { api: 90, mcp: 300 };
const seen = new Map<string, { since: number; n: number }>();
export const forgetVisitors = () => seen.clear();

/** How many seconds to wait, or 0 to go ahead. Only Vercel's own header is believed: a visitor can write the others. */
export function tooMany(request: Request, env: Record<string, string | undefined> = process.env, now = Date.now()): number {
  const path = new URL(request.url).pathname, kind = path === "/mcp" ? "mcp" : /^\/(?:api|_serverFn)\//.test(path) ? "api" : null;
  const who = env.VERCEL ? request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() : null;
  if (!kind || !who || request.method === "OPTIONS") return 0;
  const key = `${kind} ${who}`, was = seen.get(key);
  if (!was || now - was.since >= MINUTE) {
    seen.delete(key); seen.set(key, { since: now, n: 1 });
    for (const [k, v] of seen) { if (seen.size <= MOST_KEPT && now - v.since < MINUTE) break; seen.delete(k); }
    return 0;
  }
  return ++was.n > PER_MINUTE[kind] ? Math.max(1, Math.ceil((was.since + MINUTE - now) / 1000)) : 0;
}
export const slowDown = (seconds: number) => Response.json({ error: `That's a lot of questions in a minute. Try again in ${seconds} ${seconds === 1 ? "second" : "seconds"}.`, code: "slow_down" }, { status: 429, headers: { "Retry-After": String(seconds), "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" } });

/** So many at once, the rest in line, and past `waitMs` turned away. Returns how to give the place back, or null. */
export function gate(most: number, line = 24) {
  let going = 0; const waiting: Array<(ok: boolean) => void> = [];
  const leave = () => { let left = false; return () => { if (left) return; left = true; const next = waiting.shift(); if (next) next(true); else going--; }; };
  return async (waitMs: number): Promise<(() => void) | null> => {
    if (going < most) { going++; return leave(); }
    if (waiting.length >= line) return null;
    const ok = await new Promise<boolean>((done) => {
      const timer = setTimeout(() => { const at = waiting.indexOf(mine); if (at >= 0) waiting.splice(at, 1); done(false); }, waitMs), mine = (go: boolean) => { clearTimeout(timer); done(go); };
      waiting.push(mine);
    });
    return ok ? leave() : null;
  };
}
