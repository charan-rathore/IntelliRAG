import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Fifteen text sizes on one page, 14.5 next to 14, look careless without anyone being able to say why.
// Headings use clamp() and may be any size.
const SIZES = new Set([11, 12, 13, 14, 15, 16, 18, 20, 24, 28, 32, 38]);
const files = ['pages', 'squares', 'site-bar', 'landing', 'styles'];
const css = (name) => readFileSync(new URL(`../src/${name}.css`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

for (const name of files) test(`${name}.css keeps to the text sizes`, () => {
  const used = [...css(name).matchAll(/font(?:-size)?:\s*([^;}]+)/g)].flatMap((m) => {
    if (/clamp\(/.test(m[1])) return [];
    const size = /(?<![\d./])(\d+(?:\.\d+)?)px/.exec(m[1]); // the first px in "500 14px/20px mono" is the size
    return size ? [Number(size[1])] : [];
  });
  assert.deepEqual([...new Set(used)].filter((n) => !SIZES.has(n)), []);
});

for (const name of files) test(`${name}.css has no odd corners`, () => {
  const used = [...css(name).matchAll(/border-radius:\s*([^;}/]+)[;}]/g)].flatMap((m) => [...m[1].matchAll(/(?<![\d.])(\d+(?:\.\d+)?)px/g)].map((r) => Number(r[1])));
  assert.deepEqual([...new Set(used)].filter((n) => [5, 7, 9, 11, 13, 15].includes(n)), []);
});
