import { createRouter } from "@tanstack/react-router";
import { getGlobalStartContext } from "@tanstack/react-start";
import { AppErrorComponent } from "@/lib/error-component";
import { routeTree } from "./routeTree.gen";

export function getRouter() {
  // Only the server knows the number for this visit (start.ts); the router puts it on the scripts it writes.
  const nonce = typeof window === "undefined" ? (getGlobalStartContext() as { nonce?: string } | undefined)?.nonce : undefined;
  return createRouter({ routeTree, defaultErrorComponent: AppErrorComponent, ...(nonce ? { ssr: { nonce } } : {}) });
}
