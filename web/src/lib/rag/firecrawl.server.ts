/**
 * Firecrawl scrape client for URL ingestion.
 *
 * Why: the plain fetcher in ingest.server.ts reads raw HTML and strips tags,
 * so JavaScript-rendered docs sites come back nearly empty and PDFs are
 * refused. Firecrawl renders the page (or parses the PDF) and returns clean
 * markdown, which chunks along real headings.
 *
 * Opt-in: nothing changes unless FIRECRAWL_API_KEY is set (cloud) or
 * FIRECRAWL_API_URL points at a self-hosted instance. The key is never
 * included in an error message, a log line or a returned value.
 */

export const FIRECRAWL_CLOUD_URL = "https://api.firecrawl.dev";
const SCRAPE_TIMEOUT_MS = 45_000;

export type FirecrawlConfig = { baseUrl: string; apiKey?: string };

export type FirecrawlPage = {
  markdown: string;
  title: string | null;
  /** Final URL after redirects, as Firecrawl reports it. */
  finalUrl: string | null;
  contentType: string | null;
};

/**
 * `unavailable`: Firecrawl itself could not do the job (network, 401/402/429,
 * 5xx); the caller may fall back to the plain fetcher.
 * `page`: Firecrawl reached the page and the page is the problem (404, empty);
 * falling back would only repeat the failure, so the caller should surface it.
 */
export class FirecrawlError extends Error {
  constructor(
    message: string,
    readonly kind: "unavailable" | "page",
    readonly status?: number,
  ) {
    super(message);
    this.name = "FirecrawlError";
  }
}

export function firecrawlConfig(env: Record<string, string | undefined> = process.env): FirecrawlConfig | null {
  const apiKey = env.FIRECRAWL_API_KEY?.trim() || env.FIRECRAWL_KEY?.trim() || env.FIRECRAWL_API?.trim() || undefined;
  const selfHosted = env.FIRECRAWL_API_URL?.trim().replace(/\/+$/, "") || undefined;
  if (!apiKey && !selfHosted) return null;
  return { baseUrl: selfHosted ?? FIRECRAWL_CLOUD_URL, apiKey };
}

type ScrapeResponse = {
  success?: boolean;
  error?: string;
  data?: {
    markdown?: string;
    metadata?: {
      title?: string | string[];
      url?: string;
      sourceURL?: string;
      statusCode?: number;
      error?: string | null;
      contentType?: string;
    };
  };
};

export async function scrapeWithFirecrawl(
  url: string,
  config: FirecrawlConfig,
  opts: { fetchImpl?: typeof fetch; timeoutMs?: number } = {},
): Promise<FirecrawlPage> {
  const doFetch = opts.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? SCRAPE_TIMEOUT_MS);
  let res: Response;
  try {
    res = await doFetch(`${config.baseUrl}/v2/scrape`, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        ...(config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : {}),
      },
      body: JSON.stringify({
        url,
        formats: ["markdown"],
        onlyMainContent: true,
        // PDF text only; image OCR costs credits and adds noise to code docs.
        parsers: ["pdf"],
        timeout: (opts.timeoutMs ?? SCRAPE_TIMEOUT_MS) - 5_000,
      }),
    });
  } catch {
    throw new FirecrawlError("Firecrawl could not be reached.", "unavailable");
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok) {
    void res.body?.cancel().catch(() => undefined);
    if (res.status === 401 || res.status === 403) {
      throw new FirecrawlError("Firecrawl rejected the API key.", "unavailable", res.status);
    }
    if (res.status === 402) throw new FirecrawlError("Firecrawl credits are exhausted.", "unavailable", res.status);
    if (res.status === 429) throw new FirecrawlError("Firecrawl rate-limited the request.", "unavailable", res.status);
    if (res.status >= 500) throw new FirecrawlError(`Firecrawl returned HTTP ${res.status}.`, "unavailable", res.status);
    throw new FirecrawlError(`Firecrawl could not scrape this URL (HTTP ${res.status}).`, "page", res.status);
  }

  let payload: ScrapeResponse;
  try {
    payload = (await res.json()) as ScrapeResponse;
  } catch {
    throw new FirecrawlError("Firecrawl returned an unreadable response.", "unavailable");
  }
  if (payload.success === false) {
    throw new FirecrawlError("Firecrawl could not scrape this URL.", "page");
  }
  const meta = payload.data?.metadata ?? {};
  const pageStatus = meta.statusCode;
  if (typeof pageStatus === "number" && pageStatus >= 400) {
    throw new FirecrawlError(`The page returned HTTP ${pageStatus}.`, "page", pageStatus);
  }
  const markdown = (payload.data?.markdown ?? "").trim();
  if (!markdown) throw new FirecrawlError("Remote document was empty", "page");
  const rawTitle = Array.isArray(meta.title) ? meta.title[0] : meta.title;
  return {
    markdown,
    title: rawTitle?.trim() || null,
    finalUrl: meta.url ?? meta.sourceURL ?? null,
    contentType: meta.contentType ?? null,
  };
}
