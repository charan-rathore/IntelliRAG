/**
 * A public repository's files, read as its archive streams past. Nothing is
 * stored: a caller keeps what it wants from each file and the text is dropped.
 */
import { createGunzip } from "node:zlib";
import { Readable } from "node:stream";
import { gate } from "../limits.server";

/** Airflow is 84 MB packed, Feast 136, Superset 164 and Ray 203. It streams, so size costs seconds, not memory. */
const MAX_PACKED = 300 << 20;
/** Unpacking is the heaviest thing this server does. Past six at once every one of them gets slower, so the rest wait a little. */
const turn = gate(6);

/** The regular files in a tar stream, one at a time. `want` decides whose contents are read. Returns the commit it was made from, or false when it was cut short. */
export async function* tarFiles(stream: AsyncIterable<Uint8Array>, want: (path: string, size: number) => boolean): AsyncGenerator<{ path: string; text: string }, { commit: string | null } | false> {
  let held = Buffer.alloc(0), long: string | null = null, commit: string | null = null;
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
    if (!head) return false;
    if (head.every((b) => b === 0)) return { commit };
    const size = parseInt(field(head, 124, 136).trim() || "0", 8), type = String.fromCharCode(head[156]!), pad = (512 - (size % 512)) % 512;
    if (!Number.isFinite(size)) return false;
    if (type === "x" || type === "L") { // a path too long for the header comes in a record of its own
      const body = await take(size); await take(pad, false);
      if (!body) return false;
      long = type === "L" ? field(body, 0, body.length) : (/\d+ path=([^\n]+)\n/.exec(body.toString("utf8"))?.[1] ?? long);
      continue;
    }
    if (type === "g") { // git writes the commit in a comment at the top
      const body = await take(size); await take(pad, false);
      commit = /comment=([0-9a-f]{40})/.exec(body?.toString("utf8") ?? "")?.[1] ?? commit;
      continue;
    }
    const prefix = field(head, 345, 500), full = long ?? (prefix ? `${prefix}/` : "") + field(head, 0, 100);
    long = null;
    // GitHub puts everything under one folder named after the repository.
    const path = full.split("/").slice(1).join("/"), read = (type === "0" || type === "\0") && want(path, size);
    const body = await take(size, read);
    if (!body || !(await take(pad, false))) return false;
    if (read) yield { path, text: body.toString("utf8") };
  }
}

/**
 * Every file of a repository at a branch, tag or commit. `want` sees each path
 * once and decides whose text is read. Throws when the archive can't be had, is
 * over 300 MB packed, or takes longer than `timeMs`: half a repository would let
 * a caller say "nowhere" about something it never reached.
 */
export async function* archiveFiles(repo: string, ref: string, want: (path: string, size: number) => boolean, timeMs = 12_000, most = MAX_PACKED): AsyncGenerator<{ path: string; text: string }, { commit: string | null }> {
  const leave = await turn(Math.min(8_000, timeMs));
  if (!leave) throw new ArchiveError("busy");
  const abort = new AbortController(), timer = setTimeout(() => abort.abort(), timeMs);
  try {
    // No token: only public repositories can be reached this way.
    const res = await fetch(`https://codeload.github.com/${repo}/tar.gz/${encodeURIComponent(ref)}`, { signal: abort.signal, headers: { "User-Agent": "IntelliRAG" } });
    if (!res.ok || !res.body) { await res.body?.cancel(); throw new ArchiveError(res.status === 404 ? "missing" : "failed"); }
    if (Number(res.headers.get("content-length") ?? 0) > most) { await res.body.cancel(); throw new ArchiveError("big"); }
    let packed = 0;
    const counted = Readable.fromWeb(res.body as Parameters<typeof Readable.fromWeb>[0]), plain = createGunzip();
    counted.on("data", (c: Uint8Array) => { packed += c.length; if (packed > most) counted.destroy(new ArchiveError("big")); });
    counted.on("error", (e) => plain.destroy(e));
    const end = yield* tarFiles(counted.pipe(plain), want);
    if (!end) throw new ArchiveError("failed");
    return end;
  } catch (e) {
    throw e instanceof ArchiveError ? e : new ArchiveError(abort.signal.aborted ? "slow" : "failed");
  } finally {
    clearTimeout(timer); abort.abort(); leave();
  }
}

export class ArchiveError extends Error { constructor(readonly why: "missing" | "big" | "slow" | "busy" | "failed") { super(why); } }
