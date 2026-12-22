import { it } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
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

// A name in a comment is not a use. The first version of this guard scanned raw
// text, so an export could stay dead as long as some comment mentioned it - and
// this file's own comment named isVercelRuntime, which is how a dead guard
// survived the sweep that was written to catch it.
function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

function deadExports(sources: Map<string, string>, self: string): string[] {
  const unused: string[] = [];
  for (const [file, raw] of sources) {
    if (!file.includes(`${join('src', 'lib', 'rag')}`) || /\.test\./.test(file) || file === self) continue;
    const source = stripComments(raw);
    for (const m of source.matchAll(/^export\s+(?:async\s+)?(?:function\*?|const|let|class|type|interface|enum)\s+(\w+)/gm)) {
      const name = m[1]!;
      const word = new RegExp(`\\b${name}\\b`);
      const usedHere = (source.match(new RegExp(`\\b${name}\\b`, 'g')) ?? []).length > 1;
      const usedElsewhere = [...sources].some(([other, text]) => other !== file && word.test(stripComments(text)));
      if (!usedHere && !usedElsewhere) unused.push(`${relative(web, file)}: ${name}`);
    }
  }
  return unused;
}

it('counts a comment mention as no use at all', () => {
  const file = join(web, 'src', 'lib', 'rag', 'probe.ts');
  const name = ['is', 'Vercel', 'Runtime'].join('');
  const sources = new Map([
    [file, `// ${name} is mentioned here only\nexport function ${name}(): boolean {\n  return false;\n}\n`],
  ]);
  assert.deepEqual(deadExports(sources, join(web, 'src', 'lib', 'rag', 'dead-exports.test.ts')), [`src/lib/rag/probe.ts: ${name}`]);
});

it('every export of the rag library is used outside the file that declares it', () => {
  const self = resolve(fileURLToPath(import.meta.url));
  const files = ['src', 'scripts', 'server']
    .flatMap((d) => walk(join(web, d)))
    .filter((f) => resolve(f) !== self);
  const sources = new Map(files.map((f) => [f, readFileSync(f, 'utf8')]));
  assert.deepEqual(deadExports(sources, self), []);
});
