/**
 * Work that spends the owner's money or time: scoring the whole set, embedding every passage. Anyone could ask a
 * public server for it, so there it needs INTELLIRAG_OPERATOR_TOKEN. On your own machine you are the operator.
 */
import { createHash, timingSafeEqual } from "node:crypto";

const same = (a: string, b: string) => { const [x, y] = [a, b].map((t) => createHash("sha256").update(t).digest()); return timingSafeEqual(x!, y!); };
export function isOperator(request: Request | null, env: Record<string, string | undefined> = process.env): boolean {
  if (!env.VERCEL) return true;
  const token = env.INTELLIRAG_OPERATOR_TOKEN?.trim(), given = /^Bearer (.+)$/.exec(request?.headers.get("authorization") ?? "")?.[1];
  return Boolean(token && token.length >= 24 && given && same(given, token));
}
export const refused = () => Response.json({ error: "Only whoever runs this server can start that.", message: "Only whoever runs this server can start that.", code: "operator_only" }, { status: 403, headers: { "Cache-Control": "no-store" } });
