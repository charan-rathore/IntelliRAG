/**
 * Where a public repository defines its names, read from its source archive in
 * one download. Nothing is stored: the files are read as they stream past, the
 * names are kept in memory for a few minutes, and the text is dropped.
 */
import { createGunzip } from "node:zlib";
import { Readable } from "node:stream";
import { DefinitionIndex } from "./dev-entities";
import { isCodePath, isTestPath } from "./issue-scout";

const MAX_PACKED = 60_000_000, MAX_FILE = 600_000, MAX_TEXT = 80_000_000, TIME_MS = 12_000;
const KEEP_MS = 10 * 60_000, KEEP = 4;
const kept = new Map<string, { at: number; index: DefinitionIndex }>();

/** The regular files in a tar stream, one at a time. `want` decides whose contents are read. */
export async function* tarFiles(stream: AsyncIterable<Uint8Array>, want: (path: string, size: number) => boolean): AsyncGenerator<{ path: string; text: string }> {
  let held = Buffer.alloc(0), long: string | null = null;
  const source = stream[Symbol.asyncIterator]();
  /** Reads n bytes; with keep false they are thrown away without being gathered. */
  const take = async (n: number, keep = true): Promise<Buffer | null> => {
    const parts: Buffer[] = [];
    let need = n;
    for (;;) {
      const use = Math.min(need, held.length);
      if (keep && use) parts.push(held.subarray(0, use));
      held = held.subarray(use); need -= use;
      if (!need) return Buffer.concat(parts);
      const next = await source.next();
      if (next.done) return null;
      held = Buffer.from(next.value);
    }
  };
  const field = (b: Buffer, from: number, to: number) => { const s = b.toString("utf8", from, to), end = s.indexOf("\0"); return end < 0 ? s : s.slice(0, end); };
  for (;;) {
    const head = await take(512);
    if (!head || head.every((b) => b === 0)) return;
    const size = parseInt(field(head, 124, 136).trim() || "0", 8), type = String.fromCharCode(head[156]!), pad = (512 - (size % 512)) % 512;
    if (!Number.isFinite(size)) return;
    if (type === "x" || type === "L") { // a path too long for the header comes in a record of its own
      const body = await take(size); await take(pad, false);
      if (!body) return;
      long = type === "L" ? field(body, 0, body.length) : (/\d+ path=([^\n]+)\n/.exec(body.toString("utf8"))?.[1] ?? long);
      continue;
    }
    const prefix = field(head, 345, 500), full = long ?? (prefix ? `${prefix}/` : "") + field(head, 0, 100);
    long = null;
    // GitHub puts everything under one folder named after the repository.
    const path = full.split("/").slice(1).join("/"), read = (type === "0" || type === "\0") && want(path, size);
    const body = await take(size, read);
    if (!body || !(await take(pad, false))) return;
    if (read) yield { path, text: body.toString("utf8") };
  }
}

/** Null when the archive can't be read, or is too big to read in time. Callers fall back to file names. */
export async function repoDefinitions(owner: string, repo: string, branch: string, now = Date.now()): Promise<DefinitionIndex | null> {
  const key = `${owner}/${repo}@${branch}`.toLowerCase(), was = kept.get(key);
  if (was && now - was.at < KEEP_MS) return was.index;
  const abort = new AbortController(), timer = setTimeout(() => abort.abort(), TIME_MS);
  try {
    // No token: this is only reached for repositories already known to be public.
    const res = await fetch(`https://codeload.github.com/${owner}/${repo}/tar.gz/${encodeURIComponent(branch)}`, { signal: abort.signal, headers: { "User-Agent": "IntelliRAG" } });
    if (!res.ok || !res.body || Number(res.headers.get("content-length") ?? 0) > MAX_PACKED) { await res.body?.cancel(); return null; }
    let packed = 0, text = 0;
    const counted = Readable.fromWeb(res.body as Parameters<typeof Readable.fromWeb>[0]);
    counted.on("data", (c: Uint8Array) => { packed += c.length; if (packed > MAX_PACKED) abort.abort(); });
    const plain = createGunzip();
    counted.on("error", (e) => plain.destroy(e));
    const docs: Array<{ path: string; text: string }> = [];
    for await (const f of tarFiles(counted.pipe(plain), (path, size) => size <= MAX_FILE && isCodePath(path) && !isTestPath(path))) {
      text += f.text.length;
      if (text > MAX_TEXT) { abort.abort(); return null; }
      docs.push(f);
    }
    if (!docs.length) return null;
    const index = new DefinitionIndex(docs);
    kept.delete(key); kept.set(key, { at: now, index });
    for (const old of kept.keys()) { if (kept.size <= KEEP) break; kept.delete(old); }
    return index;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
