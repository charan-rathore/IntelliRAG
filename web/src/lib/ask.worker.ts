import { askRepo, type Library } from "./ask-repo";

/** The docs are sent once and kept, so every question after the first sends only itself. */
let lib: Library | null = null;
self.onmessage = (e: MessageEvent<{ n: number; lib?: Library; question: string }>) => {
  if (e.data.lib) lib = e.data.lib;
  try { self.postMessage({ n: e.data.n, answer: askRepo(lib!, e.data.question) }); } catch (error) { self.postMessage({ n: e.data.n, failed: String(error) }); }
};
