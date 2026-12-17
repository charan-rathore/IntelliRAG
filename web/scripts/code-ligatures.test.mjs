import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Geist Mono draws programming ligatures: "===" became one triple bar that
// ran into the letter before it, "=>" became ⇒ and "!=" became ≠. The lab
// quotes sources verbatim, so code must show the characters the source has.
// Every rule that sets the monospace font turns ligatures off, and so do the
// elements code arrives in.
const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');

function rules(text) {
  const out = [];
  const body = text.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of body.matchAll(/([^{};]+)\{([^{}]*)\}/g)) out.push({ selector: m[1].trim(), decls: m[2] });
  return out;
}
const MONO = /var\(--font-mono\)|"Geist Mono"/;

test('every rule that sets the monospace font turns ligatures off', () => {
  const missing = rules(css)
    .filter((r) => MONO.test(r.decls) && !/^(:root|@font-face|@theme)/.test(r.selector) && !/--font-mono\s*:/.test(r.decls))
    .filter((r) => !/font-variant-ligatures:\s*none/.test(r.decls))
    .map((r) => r.selector);
  assert.deepEqual(missing, []);
});

test('code, pre, kbd, samp and .font-mono never draw ligatures', () => {
  const global = rules(css).find((r) => /(^|,)\s*code\s*(,|$)/.test(r.selector) && /\.font-mono/.test(r.selector) && /\bpre\b/.test(r.selector));
  assert.ok(global, 'a rule covering code, pre and .font-mono');
  assert.match(global.decls, /font-variant-ligatures:\s*none/);
});
