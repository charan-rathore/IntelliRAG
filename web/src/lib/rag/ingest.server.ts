/**
 * Ingestion. A GitHub repository-root or tree URL enumerates the git tree
 * (text/code files, size and vendor filters). it does not index only README.md.
 * A blob URL still indexes that one file. Code files use function/class chunking.
 */
import { embedTexts, GeminiError } from "./gemini.server";
import { resolveEmbedRoute } from "./embed-route";
import { LOCAL_EMBED_MODEL, localEmbed, localEmbeddingsAvailable } from "./local-embed.server";
import {
  GITHUB_MAX_TOTAL_BYTES,
  githubBlobUrl,
  githubRawUrl,
  githubPullDocuments,
  isCodePath,
  languageFromPath,
  listGithubFiles,
  parseGithubUrl,
  resolveDefaultBranch,
  resolveGithubLocation,
} from "./github";
import { resolveRuntime } from "./keys.server";
import { FirecrawlError, firecrawlConfig, scrapeWithFirecrawl } from "./firecrawl.server";
import { getStorageStatus } from "./storage";
import {
  listPendingChunks,
  pendingEmbeddingCount,
  saveChunkEmbeddings,
  upsertDocument,
} from "./store.server";
import { githubCorpusId, urlCorpusId } from "./corpus-scope";
import { seedPredictedQuestions } from "./suggested-questions.server";
import { EMBEDDING_MODEL } from "./types";

const MAX_BODY = 60_000;
const MAX_FETCH_BYTES = MAX_BODY * 4;

const PDF_ERROR = "PDF ingestion is not supported yet. Convert the document to text or markdown and import that instead.";
const TRUNCATION_ERROR = "Document exceeds the supported import size (60KB); import a smaller document instead of silently truncating it.";

export function assertNotPdf(body: string) {
  // PDF readers accept a header anywhere in the first 1024 bytes, so a
  // prefixed file is still a PDF; a marker past that window is ordinary text.
  const prefix = body.slice(0, 1024);
  const headerIndex = prefix.indexOf("%PDF-");
  if (headerIndex !== -1 && Buffer.byteLength(prefix.slice(0, headerIndex)) < 1024) {
    throw new Error(PDF_ERROR);
  }
}

// Typographic punctuation arrives as entities on most exported pages. Leaving
// them undecoded put the entity itself into the imported document, so a chunk
// read "it&#8217;s" and an answer citing it repeated that.
const NAMED_ENTITIES: Record<string, string> = {
  nbsp: " ", lt: "<", gt: ">", quot: '"', apos: "'", amp: "&",
  rsquo: "\u2019", lsquo: "\u2018", rdquo: "\u201d", ldquo: "\u201c",
  mdash: "\u2014", ndash: "\u2013", hellip: "\u2026", bull: "\u2022",
  middot: "\u00b7", times: "\u00d7", divide: "\u00f7", plusmn: "\u00b1",
  deg: "\u00b0", laquo: "\u00ab", raquo: "\u00bb", copy: "\u00a9",
  reg: "\u00ae", trade: "\u2122", sect: "\u00a7", para: "\u00b6",
  euro: "\u20ac", pound: "\u00a3", yen: "\u00a5", cent: "\u00a2",
  larr: "\u2190", rarr: "\u2192", uarr: "\u2191", darr: "\u2193",
  ne: "\u2260", le: "\u2264", ge: "\u2265", minus: "\u2212", infin: "\u221e",
};

// One pass, so an escaped entity stays literal: "&amp;lt;" is the text "&lt;",
// not "<". Numeric forms (&#8217; and &#x2019;) are the ones exported pages use
// most, and the old list decoded neither.
// A tag starts with a letter (or /, !, ?) straight after "<". Without that,
// "<" is ordinary text: "if (a < b)" and "5 < 6 and 7 > 4" are prose and code,
// not markup. The loose /<[^>]+>/ ate everything between a comparison and the
// next ">", so a scraped code sample lost the rest of its line and a sentence
// lost its middle.
const TAG = /<(?:\/?[A-Za-z][^>]*|![^>]*|\?[^>]*)>/g;

function decodeEntities(text: string): string {
  return text.replace(/&(#\d+|#[xX][0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]*);/g, (whole, body: string) => {
    if (body.startsWith("#")) {
      const hex = body[1] === "x" || body[1] === "X";
      const code = hex ? Number.parseInt(body.slice(2), 16) : Number.parseInt(body.slice(1), 10);
      if (!Number.isFinite(code) || code < 1 || code > 0x10ffff) return whole;
      try {
        return String.fromCodePoint(code);
      } catch {
        return whole;
      }
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? whole;
  });
}

const PRE_BLOCK = /<pre\b[^>]*>[\s\S]*?<\/pre>/gi;

export function htmlToText(html: string): string {
  // A code sample's indentation is meaning: in Python, YAML and shell the
  // nesting decides what the sample does, so collapsing it turns a nested
  // branch into a sibling statement and the imported page ends up saying
  // something the page never said. Code blocks are lifted out before the
  // whitespace rules run and put back with their own whitespace intact.
  const preBlocks: string[] = [];
  const withoutPre = html.replace(PRE_BLOCK, (block) => {
    const inner = block.replace(TAG, "");
    preBlocks.push(decodeEntities(inner).replace(/\r\n?/g, "\n").trim());
    return `\u0000pre${preBlocks.length - 1}\u0000`;
  });
  let text = withoutPre
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<head[\s\S]*?<\/head>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<\/(p|div|section|article|header|footer|li|ul|ol|tr|table|h[1-6]|blockquote)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(TAG, " ");
  text = decodeEntities(text).replace(/[ \t]+/g, " ").replace(/\n\s*\n\s*\n+/g, "\n\n").trim();
  return text
    // A page can't contain NUL, so it marks where each <pre> was taken out.
    // eslint-disable-next-line no-control-regex
    .replace(/\u0000pre(\d+)\u0000/g, (_match, index: string) => `\n${preBlocks[Number(index)] ?? ""}\n`)
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function looksLikeHtml(body: string): boolean {
  return /^\s*(<!doctype html|<html[\s>])/i.test(body);
}

function titleFromMarkdown(body: string, fallback: string) {
  const heading = body.match(/^#\s+(.+)$/m);
  return heading?.[1]?.trim() || fallback;
}

function githubToken() {
  return process.env.GITHUB_TOKEN?.trim() || undefined;
}

const MAX_REDIRECTS = 3;
const PRIVATE_HOST_ERROR = "This URL points at a private or local address and cannot be imported";

/** True for loopback, private, link-local, and otherwise non-public IPs (v4 and v6). */
export function isPrivateIp(address: string): boolean {
  const normalized = address.trim().toLowerCase().replace(/^\[|\]$/g, "");
  const mapped = normalized.match(/::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (mapped) return isPrivateIp(mapped[1]);
  if (normalized.includes(":")) {
    // URL parsing canonicalizes dotted IPv4-mapped IPv6 to hexadecimal, so
    // normalize expanded forms too before classifying the embedded IPv4.
    let canonical: string;
    try { canonical = new URL(`http://[${normalized}]/`).hostname.slice(1, -1); }
    catch { canonical = normalized; }
    const mappedHex = canonical.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (mappedHex) {
      const high = Number.parseInt(mappedHex[1]!, 16);
      const low = Number.parseInt(mappedHex[2]!, 16);
      return isPrivateIp(`${high >>> 8}.${high & 255}.${low >>> 8}.${low & 255}`);
    }
    if (normalized === "::1" || normalized === "::") return true;
    const first = Number.parseInt(normalized.split(":")[0] || "0", 16);
    if (Number.isNaN(first)) return false;
    if ((first & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
    if ((first & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local
    return false;
  }
  const parts = normalized.split(".").map((p) => Number.parseInt(p, 10));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return false;
  const [a, b] = parts;
  return (
    a === 0 || // "this" network
    a === 10 || // RFC 1918
    a === 127 || // loopback
    (a === 100 && b >= 64 && b <= 127) || // carrier-grade NAT
    (a === 169 && b === 254) || // link-local (incl. cloud metadata 169.254.169.254)
    (a === 172 && b >= 16 && b <= 31) || // RFC 1918
    (a === 192 && b === 168) // RFC 1918
  );
}

/**
 * Fail closed on URLs that could reach internal infrastructure: reject
 * non-http(s) schemes, well-known local hostnames, private IP literals, and
 * hostnames that resolve to a private address.
 */
export async function assertPublicUrl(raw: string | URL): Promise<URL> {
  const url = typeof raw === "string" ? new URL(raw) : raw;
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Provide an http(s) URL");
  }
  const hostname = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (hostname === "localhost" || hostname.endsWith(".localhost") || hostname.endsWith(".internal")) {
    throw new Error(PRIVATE_HOST_ERROR);
  }
  const isIpLiteral = /^\d{1,3}(\.\d{1,3}){3}$/.test(hostname) || hostname.includes(":");
  if (isIpLiteral) {
    if (isPrivateIp(hostname)) throw new Error(PRIVATE_HOST_ERROR);
    return url;
  }
  const { lookup } = await import("node:dns/promises");
  let records: Array<{ address: string }>;
  try {
    records = await lookup(hostname, { all: true, verbatim: true });
  } catch {
    throw new Error(`Could not resolve host: ${hostname}`);
  }
  if (records.length === 0 || records.some((r) => isPrivateIp(r.address))) {
    throw new Error(PRIVATE_HOST_ERROR);
  }
  return url;
}

async function fetchText(url: string): Promise<string> {
  let current = await assertPublicUrl(url);
  for (let redirectCount = 0; ; redirectCount += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    try {
      const res = await fetch(current, {
        // Redirects are followed manually so every hop is re-validated
        // against the private-address rules above.
        redirect: "manual",
        signal: controller.signal,
        headers: { Accept: "text/plain, text/markdown, text/html;q=0.2", "User-Agent": "IntelliRAG" },
      });
      if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
        if (redirectCount >= MAX_REDIRECTS) throw new Error("Too many redirects");
        current = await assertPublicUrl(new URL(res.headers.get("location")!, current));
        continue;
      }
      if (!res.ok) throw new Error(`Fetch failed (${res.status})`);
      const contentType = (res.headers.get("content-type") ?? "").split(";", 1)[0]!.trim().toLowerCase();
      if (contentType === "application/pdf") {
        void res.body?.cancel().catch(() => undefined);
        throw new Error(PDF_ERROR);
      }
      let body = await readResponseText(res);
      assertNotPdf(body);
      if (contentType.includes("text/html") || looksLikeHtml(body)) body = htmlToText(body);
      if (!body.trim()) throw new Error("Remote document was empty");
      if (body.length > MAX_BODY) throw new Error(TRUNCATION_ERROR);
      return body;
    } finally {
      clearTimeout(timer);
    }
  }
}

/**
 * A non-GitHub web page. With Firecrawl configured, the page is rendered (or
 * the PDF parsed) into markdown; if Firecrawl itself is unavailable (key,
 * credits, rate limit, outage) the plain fetcher still runs, so a Firecrawl
 * problem never makes an import fail that would have worked before.
 * The URL is checked against private addresses first either way: Firecrawl
 * fetches from its own network, but IntelliRAG should not ask it to probe
 * internal hosts on a visitor's behalf.
 */
/**
 * Below this many characters of text, a plain fetch that stands in for
 * Firecrawl is treated as an unrendered app shell rather than the page.
 * A judgement threshold, not a measured one: a real article clears it easily.
 */
export const FALLBACK_MIN_TEXT = 200;

export async function fetchWebPage(
  url: string,
  env: Record<string, string | undefined> = process.env,
): Promise<{ body: string; title: string | null; via: "firecrawl" | "fetch"; notice: string | null }> {
  const config = firecrawlConfig(env);
  let unavailable: string | null = null;
  if (config) {
    await assertPublicUrl(url);
    try {
      const page = await scrapeWithFirecrawl(url, config);
      if (page.markdown.length > MAX_BODY) throw new Error(TRUNCATION_ERROR);
      return { body: page.markdown, title: page.title, via: "firecrawl", notice: null };
    } catch (error) {
      if (!(error instanceof FirecrawlError) || error.kind === "page") throw error;
      unavailable = error.message;
      console.warn(`[ingest] ${error.message} Falling back to a plain fetch.`);
    }
  }
  const body = await fetchText(url);
  if (!unavailable) return { body, title: null, via: "fetch", notice: null };
  // The fallback cannot render JavaScript. On a client-rendered page it reads
  // the app shell, and importing that would leave an empty source that looks
  // imported. Fail with both reasons instead.
  if (body.trim().length < FALLBACK_MIN_TEXT) {
    throw new Error(
      `${unavailable} A plain fetch returned only ${body.trim().length} characters of text, which looks like a page that needs JavaScript to render. Nothing was imported.`,
    );
  }
  return {
    body,
    title: null,
    via: "fetch",
    notice: `${unavailable} Imported with a plain fetch instead, which does not run JavaScript or read PDFs; check that the source has the text you expect.`,
  };
}

async function readResponseText(res: Response): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const chunks: string[] = [];
  let bytesRead = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value.byteLength > MAX_FETCH_BYTES - bytesRead) {
        await reader.cancel().catch(() => undefined);
        throw new Error(TRUNCATION_ERROR);
      }
      bytesRead += value.byteLength;
      const chunk = decoder.decode(value, { stream: true });
      if (chunk) chunks.push(chunk);
    }
    chunks.push(decoder.decode());
    return chunks.join("");
  } catch (error) {
    await reader.cancel().catch(() => undefined);
    if (error instanceof TypeError && "code" in error && error.code === "ERR_ENCODING_INVALID_ENCODED_DATA") {
      throw new Error("Remote document is not valid UTF-8; convert it to UTF-8 text before importing.");
    }
    throw error;
  } finally {
    reader.releaseLock();
  }
}

export async function ingestText(input: {
  title: string;
  body: string;
  sourceType: "markdown" | "github" | "url" | "seed";
  sourceUri?: string;
  slugHint?: string;
  originRepo?: string | null;
  originRef?: string | null;
  filepath?: string | null;
  language?: string | null;
  chunkKind?: "prose" | "code";
}) {
  assertNotPdf(input.body.trimStart());
  const raw = looksLikeHtml(input.body) ? htmlToText(input.body) : input.body;
  const body = raw.trim();
  if (body.length > MAX_BODY) throw new Error(TRUNCATION_ERROR);
  if (body.length < 40) throw new Error("Document is too short to index");
  const title = titleFromMarkdown(body, input.title);
  const result = await upsertDocument({
    title,
    body,
    sourceType: input.sourceType,
    sourceUri: input.sourceUri,
    slugHint: input.slugHint || input.title,
    originRepo: input.originRepo,
    originRef: input.originRef,
    filepath: input.filepath,
    language: input.language,
    chunkKind: input.chunkKind,
  });
  try {
    await seedPredictedQuestions({
      corpusId: result.corpusId,
      documentSlug: result.slug,
      body,
      title,
    });
  } catch (err) {
    console.error("[intellirag] question prediction failed", err);
  }
  return result;
}

async function ingestGithubRepo(target: {
  owner: string;
  repo: string;
  ref: string | null;
  path?: string;
}) {
  const token = githubToken();
  const requestedRef = target.ref || (await resolveDefaultBranch(target.owner, target.repo, token));
  const { ref, path, sha, treeSha } = await resolveGithubLocation({
    owner: target.owner, repo: target.repo, ref: requestedRef, path: target.path ?? "", token,
  });
  const { files } = await listGithubFiles({
    owner: target.owner,
    repo: target.repo,
    ref: treeSha,
    prefix: path,
    token,
  });
  if (!files.length) {
    throw new Error("No ingestible text/code files found in that GitHub tree (binaries and vendor dirs are skipped).");
  }
  let total = 0;
  let ingested = 0;
  let skipped = 0;
  const titles: string[] = [];
  let firstFailure: unknown;
  for (const file of files) {
    if (total >= GITHUB_MAX_TOTAL_BYTES) break;
    const raw = githubRawUrl(target.owner, target.repo, sha, file.path);
    try {
      const body = await fetchText(raw);
      total += body.length;
      const code = isCodePath(file.path);
      const result = await ingestText({
        title: file.path,
        body,
        sourceType: "github",
        sourceUri: githubBlobUrl(target.owner, target.repo, sha, file.path),
        slugHint: `${target.repo}-${file.path}`,
        originRepo: `${target.owner}/${target.repo}`,
        originRef: `${ref}@${sha.slice(0, 7)}`,
        filepath: file.path,
        language: languageFromPath(file.path),
        chunkKind: code ? "code" : "prose",
      });
      if (result.skipped) skipped += 1;
      else ingested += 1;
      titles.push(result.slug);
    } catch (error) {
      firstFailure ??= error;
      skipped += 1;
    }
  }
  if (titles.length === 0) {
    throw new Error("No files were imported from that GitHub tree.", { cause: firstFailure });
  }
  return {
    ingested,
    skipped,
    titles,
    originRepo: `${target.owner}/${target.repo}`,
    originRef: `${ref}@${sha.slice(0, 7)}`,
    fileCount: files.length,
    corpusId: githubCorpusId(`${target.owner}/${target.repo}`, `${ref}@${sha.slice(0, 7)}`),
  };
}

async function ingestGithubIssue(owner: string, repo: string, number: number) {
  const token = githubToken();
  const headers: Record<string, string> = { Accept: "application/vnd.github+json", "User-Agent": "IntelliRAG" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const base = `https://api.github.com/repos/${owner}/${repo}/issues/${number}`;
  const response = await fetch(base, { headers, signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error(`GitHub issue fetch failed (${response.status})`);
  const issue = await response.json() as { title: string; body: string | null; html_url: string; state: string; comments: number };
  let comments: Array<{ body: string; html_url: string }> = [];
  if (issue.comments) {
    const res = await fetch(`${base}/comments?per_page=100`, { headers, signal: AbortSignal.timeout(15_000) });
    if (!res.ok) throw new Error(`GitHub issue comments fetch failed (${res.status})`);
    comments = await res.json();
  }
  const title = `${owner}/${repo} #${number}: ${issue.title}`;
  const body = [`# ${title}`, `State: ${issue.state}`, issue.body ?? "", ...comments.map((c, i) => `## Comment ${i + 1}\nSource: ${c.html_url}\n\n${c.body}`)].join("\n\n");
  if (body.length > MAX_BODY || issue.comments > comments.length) throw new Error("Issue exceeds the supported import size; import a smaller document instead of silently truncating it.");
  const result = await ingestText({ title, body, sourceType: "url", sourceUri: issue.html_url, slugHint: `${owner}-${repo}-issue-${number}` });
  return { ingested: result.skipped ? 0 : 1, skipped: result.skipped ? 1 : 0, titles: [result.slug], corpusId: urlCorpusId(issue.html_url) };
}

/** Filename segment of a URL, percent-decoded when the escapes are valid. */
export function safeUrlBasename(url: string): string {
  const raw = url.split("/").pop() || "document";
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

async function ingestGithubPull(owner: string, repo: string, number: number) {
  const token = githubToken();
  const headers: Record<string, string> = { Accept: "application/vnd.github+json", "User-Agent": "IntelliRAG" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const base = `https://api.github.com/repos/${owner}/${repo}/pulls/${number}`;
  const detail = await fetch(base, { headers, signal: AbortSignal.timeout(15_000) });
  if (!detail.ok) throw new Error(`GitHub PR fetch failed (${detail.status})`);
  const pr = await detail.json() as { title: string; body: string | null; html_url: string; state: string; changed_files: number };
  if (pr.changed_files > 100) throw new Error("PR has over 100 changed files; import a smaller PR instead of silently dropping files.");
  const response = await fetch(`${base}/files?per_page=100`, { headers, signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error(`GitHub PR file fetch failed (${response.status})`);
  const files = await response.json() as Array<{ filename: string; status: string; patch?: string | null; additions: number; deletions: number }>;
  if (files.length !== pr.changed_files) throw new Error("PR file list is incomplete; cannot claim complete PR ingestion.");
  const [document] = githubPullDocuments({ ...pr, number, files }, owner, repo);
  if (document!.body.length > MAX_BODY) throw new Error(TRUNCATION_ERROR);
  const result = await ingestText({ title: document!.title, body: document!.body, sourceType: "url", sourceUri: pr.html_url, slugHint: `${owner}-${repo}-pr-${number}` });
  return { ingested: result.skipped ? 0 : 1, skipped: result.skipped ? 1 : 0, titles: [result.slug], corpusId: result.corpusId };
}

export async function ingestFromUrl(url: string) {
  const trimmed = url.trim();
  if (!/^https?:\/\//i.test(trimmed)) throw new Error("Provide an http(s) URL");
  const gh = parseGithubUrl(trimmed);
  if (gh?.kind === "issue") return ingestGithubIssue(gh.owner, gh.repo, gh.number);
  if (gh?.kind === "pull") return ingestGithubPull(gh.owner, gh.repo, gh.number);
  if (gh?.kind === "blob") {
    const { sha, ref, path } = /^[a-f0-9]{40}$/i.test(gh.ref)
      ? { sha: gh.ref.toLowerCase(), ref: gh.ref, path: gh.path }
      : await resolveGithubLocation({ ...gh, token: githubToken() });
    if (!path) throw new Error("GitHub file URL has no file path");
    const body = await fetchText(githubRawUrl(gh.owner, gh.repo, sha, path));
    const code = isCodePath(path);
    const result = await ingestText({
      title: path.split("/").pop() || path,
      body,
      sourceType: "github",
      sourceUri: githubBlobUrl(gh.owner, gh.repo, sha, path),
      slugHint: `${gh.repo}-${path}`,
      originRepo: `${gh.owner}/${gh.repo}`,
      originRef: `${ref}@${sha.slice(0, 7)}`,
      filepath: path,
      language: languageFromPath(path),
      chunkKind: code ? "code" : "prose",
    });
    return {
      ingested: result.skipped ? 0 : 1,
      skipped: result.skipped ? 1 : 0,
      titles: [result.slug],
      corpusId: result.corpusId,
    };
  }
  if (gh?.kind === "tree") {
    return ingestGithubRepo({ owner: gh.owner, repo: gh.repo, ref: gh.ref, path: gh.path });
  }
  if (gh?.kind === "repo") {
    return ingestGithubRepo({ owner: gh.owner, repo: gh.repo, ref: gh.ref });
  }
  const { body, title: pageTitle, via, notice } = await fetchWebPage(trimmed);
  const name = safeUrlBasename(trimmed);
  const result = await ingestText({
    title: titleFromMarkdown(body, pageTitle || name.replace(/\.[a-z]+$/i, "")),
    body,
    sourceType: "url",
    sourceUri: trimmed,
  });
  return {
    ingested: result.skipped ? 0 : 1,
    skipped: result.skipped ? 1 : 0,
    titles: [result.slug],
    corpusId: urlCorpusId(trimmed),
    via,
    ...(notice ? { notice } : {}),
  };
}

/** @deprecated single-file helper kept for tests that fetch one URL. */
export async function fetchRemoteDocument(url: string): Promise<{
  title: string;
  body: string;
  sourceUri: string;
  sourceType: "github" | "url";
}> {
  const trimmed = url.trim();
  const gh = parseGithubUrl(trimmed);
  if (gh?.kind === "repo" || gh?.kind === "tree" || gh?.kind === "issue" || gh?.kind === "pull") {
    throw new Error("Repository URLs ingest via ingestFromUrl (tree enumeration), not a single README.");
  }
  const raw =
    gh?.kind === "blob" ? githubRawUrl(gh.owner, gh.repo, gh.ref, gh.path) : trimmed;
  const body = await fetchText(raw);
  const name = safeUrlBasename(raw);
  return {
    title: titleFromMarkdown(body, name.replace(/\.[a-z]+$/i, "")),
    body,
    sourceUri: trimmed,
    sourceType: gh ? "github" : "url",
  };
}

/**
 * Why an embedding call stopped, as a sanitized status CATEGORY. The kind is
 * derived from the HTTP status alone: the code cannot tell whether a 400/422
 * was about the request content or the model/config, and an auth or
 * not-found status is a category, not a diagnosed cause. The message is a
 * fixed string with the status code interpolated; provider payloads (which
 * can echo request data or keys) are never copied into it.
 */
export type EmbedStop = {
  kind:
    | "request-rejected"
    | "authentication"
    | "not-found"
    | "rate-limited"
    | "server-error"
    | "provider-error"
    | "invalid-response"
    | "network";
  status?: number;
  message: string;
};

/**
 * Classify ONLY errors from the provider boundary (embedTexts). Anything
 * else - persistence failures, programming errors - returns null so the
 * caller rethrows it unchanged.
 */
export function classifyEmbedStop(error: unknown): EmbedStop | null {
  if (error instanceof GeminiError) {
    // Only an error built from an actual provider HTTP response may be
    // labeled with a status category. A contract violation means the
    // provider answered OK but the payload failed validation: honest
    // label, NO status (none was observed). Any other GeminiError is a
    // local precondition/programming error and must propagate.
    if (error.contractViolation) {
      return {
        kind: "invalid-response",
        message: "Embedding stopped: the provider response failed validation (no HTTP error was returned).",
      };
    }
    if (!error.fromProviderResponse) return null;
    const status = error.status;
    if (status === 400 || status === 422) {
      return { kind: "request-rejected", status, message: `Embedding stopped: the provider rejected the request (HTTP ${status}).` };
    }
    if (status === 401 || status === 403) {
      return { kind: "authentication", status, message: `Embedding stopped: the provider returned an authentication error (HTTP ${status}).` };
    }
    if (status === 404) {
      return { kind: "not-found", status, message: "Embedding stopped: the provider returned not found (HTTP 404)." };
    }
    if (status === 429) {
      return { kind: "rate-limited", status, message: "Embedding stopped: the provider rate-limited the request (HTTP 429)." };
    }
    if (status >= 500 && status <= 599) {
      return { kind: "server-error", status, message: `Embedding stopped: the provider returned a server error (HTTP ${status}).` };
    }
    return { kind: "provider-error", status, message: `Embedding stopped: the provider returned HTTP ${status}.` };
  }
  if (
    (error instanceof Error && (error.name === "AbortError" || error.name === "TimeoutError")) ||
    (error instanceof TypeError && error.message.startsWith("fetch failed"))
  ) {
    return { kind: "network", message: "Embedding stopped: the provider could not be reached (network error)." };
  }
  return null;
}

export async function embedPendingBatch() {
  const storage = getStorageStatus();
  if (!storage.denseAvailable) {
    throw new GeminiError(
      storage.warning || "Durable DATABASE_URL is required before embeddings can be stored.",
      503,
    );
  }
  const runtime = resolveRuntime();
  // resolveEmbedRoute short-circuits on a hosted key: it never probes the
  // local pipeline, so a hosted deploy never loads a model just to choose.
  const route = await resolveEmbedRoute(Boolean(runtime.embed), localEmbeddingsAvailable);
  if (route === "none") {
    throw new GeminiError("Add a Gemini or OpenRouter API key to embed documents", 401);
  }
  const pending = await listPendingChunks(8, route === "local" ? LOCAL_EMBED_MODEL : EMBEDDING_MODEL);
  if (!pending.length) {
    return { embedded: 0, remaining: 0, model: null as string | null };
  }
  // Local embeddings are the no-key fallback: computed on this machine, the
  // text never leaves it. Hosted embeddings stay the default when a key
  // exists, and chunks pending for one model do not mask the other.
  // Provider boundary ONLY: a hosted rejection stops the call with a typed,
  // sanitized reason. Save/count errors and programming errors propagate.
  let embedded: { model: string; vectors: number[][] };
  if (route === "local") {
    embedded = {
      model: LOCAL_EMBED_MODEL,
      vectors: (await localEmbed(pending.map((c) => `${c.title}\n${c.text}`), "document")).map((v) =>
        Array.from(v),
      ),
    };
  } else {
    try {
      embedded = await embedTexts(
        pending.map((c) => ({ title: c.title, text: c.text, task: "document" as const })),
      );
    } catch (error) {
      const stop = classifyEmbedStop(error);
      if (!stop) throw error;
      const remaining = await pendingEmbeddingCount(EMBEDDING_MODEL);
      return { embedded: 0, remaining, model: null as string | null, stop };
    }
  }
  const { model, vectors } = embedded;
  await saveChunkEmbeddings(
    pending.map((c, i) => ({
      id: c.id,
      embedding: vectors[i] ?? [],
      model,
    })),
  );
  const remaining = await pendingEmbeddingCount(route === "local" ? LOCAL_EMBED_MODEL : EMBEDDING_MODEL);
  return { embedded: pending.length, remaining, model };
}
