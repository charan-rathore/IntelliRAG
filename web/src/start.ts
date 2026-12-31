import { createMiddleware, createStart } from "@tanstack/react-start";
import { slowDown, tooMany } from "./lib/limits.server";
import { changes, headersFor, KEEP_PAGE, movedTo, newNonce, sealed } from "./lib/security-headers";

/** Every page and every answer goes out with the same rules. */
const guard = createMiddleware().server(async ({ next, request }) => {
  const moved = movedTo(request);
  if (moved) return Response.redirect(moved, 308);
  const wait = tooMany(request);
  if (wait) return slowDown(wait);
  const nonce = newNonce(), dev = import.meta.env.DEV, result = await next({ context: { nonce } });
  const page = result.response.headers.get("content-type")?.includes("text/html") ?? false, rules = { page, nonce, dev, preview: process.env.VERCEL_ENV === "preview", https: new URL(request.url).protocol === "https:" };
  let scripts: string[] | undefined;
  if (page && !dev && request.method === "GET") {
    const was = result.response, made = await sealed(await was.text(), nonce), headers = new Headers(was.headers);
    headers.delete("content-length");
    if (was.status === 200 && !changes(new URL(request.url).pathname)) headers.set("Vercel-CDN-Cache-Control", KEEP_PAGE);
    scripts = made.scripts;
    result.response = new Response(made.html, { status: was.status, statusText: was.statusText, headers });
  }
  for (const [name, value] of Object.entries(headersFor({ ...rules, scripts }))) result.response.headers.set(name, value);
  return result;
});

export const startInstance = createStart(() => ({ requestMiddleware: [guard] }));
