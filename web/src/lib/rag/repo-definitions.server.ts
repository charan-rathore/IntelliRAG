/**
 * Where a public repository defines its names, read from its source archive in
 * one download. Nothing is stored: the files are read as they stream past, the
 * names are kept in memory for a few minutes, and the text is dropped.
 */
import { DefinitionIndex } from "./dev-entities";
import { isCodePath, isTestPath } from "./issue-scout";
import { archiveFiles } from "./repo-archive.server";

const MAX_FILE = 600_000, MAX_TEXT = 80_000_000;
const KEEP_MS = 10 * 60_000, KEEP = 4;
const kept = new Map<string, { at: number; index: DefinitionIndex }>();

/** Null when the archive can't be read, or is too big to read in time. Callers fall back to file names. */
export async function repoDefinitions(owner: string, repo: string, branch: string, now = Date.now()): Promise<DefinitionIndex | null> {
  const key = `${owner}/${repo}@${branch}`.toLowerCase(), was = kept.get(key);
  if (was && now - was.at < KEEP_MS) return was.index;
  try {
    let text = 0;
    const docs: Array<{ path: string; text: string }> = [];
    for await (const f of archiveFiles(`${owner}/${repo}`, branch, (path, size) => size <= MAX_FILE && isCodePath(path) && !isTestPath(path))) {
      text += f.text.length;
      if (text > MAX_TEXT) return null;
      docs.push(f);
    }
    if (!docs.length) return null;
    const index = new DefinitionIndex(docs);
    kept.delete(key); kept.set(key, { at: now, index });
    for (const old of kept.keys()) { if (kept.size <= KEEP) break; kept.delete(old); }
    return index;
  } catch {
    return null;
  }
}
