/**
 * Files a visitor has already read, kept in their own browser under a
 * fingerprint of what is in them. A file that hasn't changed is never fetched
 * twice, one that has gets a new fingerprint, and so nothing has to expire.
 * What arrives is checked against the fingerprint before it is kept. Without a
 * cache (an old browser, a private window, a test) everything is simply fetched.
 */
const SHELF = "ir-docs-1", MOST = 1500, LISTS = "ir-lists-1", FRESH = 10 * 60_000;
const open = async (name: string): Promise<Cache | null> => { try { return typeof caches === "undefined" ? null : await caches.open(name); } catch { return null; } };
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((n) => n.toString(16).padStart(2, "0")).join("");

/** `git:<sha1>`, as GitHub lists files, or `sha256:<base64>`, as jsDelivr does. */
export async function matches(mark: string, body: ArrayBuffer): Promise<boolean> {
  const at = mark.indexOf(":"), kind = mark.slice(0, at), want = mark.slice(at + 1);
  if (kind === "sha256") return btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest("SHA-256", body)))) === want;
  // Git hashes a file as "blob <bytes>\0" and then the file.
  const head = new TextEncoder().encode(`blob ${body.byteLength}\0`), all = new Uint8Array(head.length + body.byteLength); all.set(head); all.set(new Uint8Array(body), head.length);
  return hex(await crypto.subtle.digest("SHA-1", all)) === want;
}

/** The file's text: from this browser when its fingerprint is known here, otherwise from the network. Empty when it can't be had. */
export async function textOf(url: string, mark: string | undefined): Promise<string> {
  const shelf = mark ? await open(SHELF) : null, key = `https://kept.invalid/${encodeURIComponent(mark ?? "")}`;
  const had = await shelf?.match(key).catch(() => undefined); if (had) return had.text();
  const r = await fetch(url, { signal: AbortSignal.timeout(20_000) }); if (!r.ok) return "";
  const body = await r.arrayBuffer();
  if (shelf && mark && (await matches(mark, body).catch(() => false))) await shelf.put(key, new Response(body)).catch(() => undefined);
  return new TextDecoder().decode(body);
}

/** Oldest out first, so it can't grow without end. */
export async function tidy(): Promise<void> {
  const shelf = await open(SHELF), keys = await shelf?.keys().catch(() => []); if (!shelf || !keys || keys.length <= MOST) return;
  await Promise.all(keys.slice(0, keys.length - MOST).map((k) => shelf.delete(k).catch(() => false)));
}

/** A repo's list of files costs one of a visitor's sixty requests an hour, so it is good for ten minutes. */
export async function listOf<T>(url: string, get: () => Promise<T | null>, now = Date.now()): Promise<T | null> {
  const shelf = await open(LISTS), had = await shelf?.match(url).catch(() => undefined);
  if (had && now - Number(had.headers.get("x-at")) < FRESH) return had.json() as Promise<T>;
  const got = await get();
  if (got && shelf) await shelf.put(url, new Response(JSON.stringify(got), { headers: { "x-at": String(now) } })).catch(() => undefined);
  return got;
}

const DONE = "ir-done-1", MOST_DONE = 600;
/** For what can't change any more, like a commit: asked for once, then always from here. */
export async function forever<T>(key: string, get: () => Promise<T>): Promise<T> {
  const shelf = await open(DONE), at = `https://kept.invalid/${encodeURIComponent(key)}`, had = await shelf?.match(at).catch(() => undefined);
  if (had) return had.json() as Promise<T>;
  const got = await get();
  if (shelf) {
    await shelf.put(at, new Response(JSON.stringify(got))).catch(() => undefined);
    const keys = await shelf.keys().catch(() => []);
    if (keys.length > MOST_DONE) await Promise.all(keys.slice(0, keys.length - MOST_DONE).map((k) => shelf.delete(k).catch(() => false)));
  }
  return got;
}
