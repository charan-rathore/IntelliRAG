/**
 * Web search, for the moment a project's own docs run out.
 *
 * What comes back is a list of links to read. It is never mixed into an
 * answer's evidence, which stays limited to the project itself.
 */
export type WebHit = { title: string; url: string; snippet: string };

export type WebQuery = {
  query: string;
  /** What the search is for: what should rank first, what to leave out, which facts to pull. */
  objective: string;
  limit?: number;
  /** owner/name, when only pages about this project will do. */
  project?: string;
  /** The quoted part has to be on the page, word for word. */
  exact?: boolean;
};

/** One company's search API. Adding another means writing one of these and listing it in index.ts. */
export type Provider = {
  name: string;
  /** The environment variable that holds its key. */
  keyName: string;
  search: (ask: WebQuery, key: string, fetchImpl?: typeof fetch) => Promise<WebHit[]>;
};
