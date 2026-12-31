import { createStart } from "@tanstack/react-start";
import { createMiddleware } from "@tanstack/react-start";
import { headersFor, newNonce } from "./lib/security-headers";

/** Every page and every answer goes out with the same rules. A page's own scripts carry a number made for that one visit. */
const guard = createMiddleware().server(async ({ next, request }) => {
  const nonce = newNonce(), result = await next({ context: { nonce } });
  const page = result.response.headers.get("content-type")?.includes("text/html") ?? false;
  for (const [name, value] of Object.entries(headersFor({ page, nonce, dev: import.meta.env.DEV, preview: process.env.VERCEL_ENV === "preview", https: new URL(request.url).protocol === "https:" }))) result.response.headers.set(name, value);
  return result;
});

export const startInstance = createStart(() => ({ requestMiddleware: [guard] }));
