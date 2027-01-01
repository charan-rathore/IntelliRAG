/**
 * Asks a decision model: a model that writes nothing, and only gives each allowed answer a probability.
 * Jev (typesafe.ai) made the shape and several open models speak it too, so `url` can be one on your own machine.
 *
 * It's optional and it uses the person's own key. In their terminal or the extension it goes straight there. On the site
 * it comes with one search, in a header, and is forgotten when that search is answered. Nothing here decides: code finds what to ask
 * about, the model says how likely, and what comes back is always shown with the line it's about.
 */
export type Question =
  | { type: "noul"; instructions: unknown; criteria?: { true: string; false: string } }
  | { type: "choice"; instructions: unknown; criteria: Record<string, string> };
export type Answer = { type: "noul"; noul: number } | { type: "choice"; choice: string; probabilities: Record<string, number>; confidence?: number };
export type Jev = { key?: string; url?: string; model?: string; fetch?: typeof fetch; timeMs?: number };

export const JEV_URL = "https://api.typesafe.ai/v1/systemone";
/** A version with two years of support, so an answer doesn't change because the name moved. */
export const JEV_MODEL = "jev-1.16.0";

/** JEV_API_KEY, or JEV_URL for an open model that needs none. Null when neither is set. */
export function jevFrom(env: Record<string, string | undefined>): Jev | null {
  const key = (env.JEV_API_KEY ?? env.TYPESAFE_API_KEY)?.trim() || undefined, url = env.JEV_URL?.trim() || undefined, model = env.JEV_MODEL?.trim() || undefined;
  return key || url ? { key, url, model } : null;
}

/** Shapes that are always a credential. Each one has a prefix its maker chose so that it can be found. */
const SECRET = new RegExp([
  String.raw`gh[pousr]_[A-Za-z0-9]{30,}`, String.raw`github_pat_[A-Za-z0-9_]{40,}`, String.raw`(?:AKIA|ASIA)[A-Z0-9]{16}\b`, String.raw`AIza[\w-]{35}`,
  String.raw`sk-(?:ant|proj|or|jev|live)-[\w-]{16,}`, String.raw`[sr]k_live_[A-Za-z0-9]{20,}`, String.raw`xox[abprs]-[A-Za-z0-9-]{10,}`, String.raw`glpat-[\w-]{20}`, String.raw`npm_[A-Za-z0-9]{36}`,
  String.raw`-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----`,
].join("|"), "g");
export const hasSecret = (text: string) => text.search(SECRET) >= 0;
/** Nobody's key leaves with a question, whatever the question is about. */
export const redact = (text: string) => text.replace(SECRET, "[removed: looks like a key]");
const clean = (v: unknown): unknown => (typeof v === "string" ? redact(v) : Array.isArray(v) ? v.map(clean) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clean(x)])) : v);

export class JevError extends Error {}
const WHY: Record<number, string> = { 401: "The key was refused.", 402: "The account behind the key has no credit left.", 403: "The key was refused.", 413: "The change is too long for one question.", 429: "It's getting too many questions right now." };

const isP = (n: unknown): n is number => typeof n === "number" && n >= 0 && n <= 1;
function read(q: Question, a: unknown): Answer | null {
  const r = a as Record<string, unknown> | null;
  if (!r || typeof r !== "object") return null;
  if (q.type === "noul") return isP(r.noul) ? { type: "noul", noul: r.noul } : null;
  const p = r.probabilities as Record<string, number> | undefined;
  return typeof r.choice === "string" && Object.hasOwn(q.criteria, r.choice) && p && isP(p[r.choice]) ? { type: "choice", choice: r.choice, probabilities: p, ...(isP(r.confidence) ? { confidence: r.confidence } : {}) } : null;
}

/** One request, up to forty questions. An answer that doesn't fit its question is left out, never guessed at. */
export async function decide<K extends string>(jev: Jev, state: unknown, questions: Record<K, Question>): Promise<Partial<Record<K, Answer>>> {
  const names = (Object.keys(questions) as K[]).slice(0, 40);
  if (!names.length) return {};
  const url = jev.url ?? JEV_URL, at = new URL(url);
  // A key over plain http can be read by anybody on the way, unless it never leaves this machine.
  if (at.protocol !== "https:" && !/^(?:localhost|127\.0\.0\.1|\[::1\])$/.test(at.hostname)) throw new JevError("JEV_URL has to start with https://, unless it's on this machine.");
  let res: Response;
  try {
    res = await (jev.fetch ?? fetch)(url, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(jev.timeMs ?? 15_000),
      headers: { "Content-Type": "application/json", ...(jev.key ? { Authorization: `Bearer ${jev.key}` } : {}) },
      body: JSON.stringify({ model: jev.model ?? JEV_MODEL, state: clean(state), questions: clean(Object.fromEntries(names.map((n) => [n, questions[n]]))) }),
    });
  } catch (e) { throw new JevError(e instanceof Error && e.name === "TimeoutError" ? "It took too long to answer." : `Couldn't reach ${at.host}.`); }
  // What the server says back could hold the key, so only the number is repeated.
  if (!res.ok) throw new JevError(WHY[res.status] ?? `It answered ${res.status}.`);
  const body = (await res.json().catch(() => null)) as { answers?: Record<string, unknown> } | null;
  const out: Partial<Record<K, Answer>> = {};
  for (const n of names) { const a = read(questions[n], body?.answers?.[n]); if (a) out[n] = a; }
  return out;
}
