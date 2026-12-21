import { it } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

// An export of the rag library that nothing else names is dead code: it reads
// like a live guard or setting (isVercelRuntime, CACHE_JACCARD) while no path
// runs it. Every export must be named somewhere outside its own file, by
// production code or by a test.
const web = fileURLToPath(new URL('../../../', import.meta.url));

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name.startsWith('.')) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else if (/\.(ts|tsx|mjs|cjs|js)$/.test(name)) out.push(path);
  }
  return out;
}

it('every export of the rag library is used outside the file that declares it', () => {
  const self = fileURLToPath(import.meta.url);
  const files = ['src', 'scripts', 'server'].flatMap((d) => walk(join(web, d))).filter((f) => f !== self);
  const sources = new Map(files.map((f) => [f, readFileSync(f, 'utf8')]));
  const unused: string[] = [];
  for (const [file, source] of sources) {
    if (!file.includes(`${join('src', 'lib', 'rag')}`) || /\.test\./.test(file)) continue;
    for (const m of source.matchAll(/^export\s+(?:async\s+)?(?:function\*?|const|let|class|type|interface|enum)\s+(\w+)/gm)) {
      const name = m[1]!;
      const word = new RegExp(`\\b${name}\\b`);
      const usedHere = (source.match(new RegExp(`\\b${name}\\b`, 'g')) ?? []).length > 1;
      const usedElsewhere = [...sources].some(([other, text]) => other !== file && word.test(text));
      if (!usedHere && !usedElsewhere) unused.push(`${relative(web, file)}: ${name}`);
    }
  }
  assert.deepEqual(unused, []);
});
