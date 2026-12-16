import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
const read = (text) => Object.fromEntries([...text.matchAll(/--color-([\w-]+):\s*(#[\da-f]{6});/gi)].map((m) => [m[1], m[2]]));
// A theme file imported by styles.css overrides the paper tokens at :root.
// Its first :root block is the shipped palette; scoped blocks (the chapter
// stage's paper sheet) come later and are not page tokens.
const themeImport = css.match(/@import\s+"\.\/(theme-[\w-]+\.css)";/);
const themeRoot = themeImport
  ? (readFileSync(new URL(`../src/${themeImport[1]}`, import.meta.url), 'utf8').match(/:root\s*\{[^}]*\}/) ?? [''])[0]
  : '';
const tokens = { ...read(css), ...read(themeRoot) };
function luminance(hex) {
  const rgb = hex.slice(1).match(/../g).map((v) => parseInt(v, 16) / 255).map((v) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
}
function contrast(a, b) {
  const values = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (values[0] + 0.05) / (values[1] + 0.05);
}
test('warm-dark text tokens meet normal-text contrast on every opaque surface', () => {
  for (const fg of ['fg', 'muted', 'subtle', 'primary', 'good', 'warn', 'bad']) {
    for (const bg of ['bg', 'surface', 'raised']) {
      assert.ok(contrast(tokens[fg], tokens[bg]) >= 4.5, `${fg} on ${bg}: ${contrast(tokens[fg], tokens[bg]).toFixed(2)}`);
    }
  }
});
test('primary button label has contrast on normal and hover fills', () => {
  for (const bg of ['action', 'action-hover']) {
    assert.ok(contrast(tokens['primary-fg'], tokens[bg]) >= 4.5, `button on ${bg}`);
  }
});
test('theme-color matches the app background token', () => {
  // Browser chrome follows the app background (paper redesign #111: bg is
  // --color-bg, currently light). Pin the relationship, not the value, so a
  // deliberate palette change updates one token.
  assert.ok(readFileSync(new URL('../src/routes/__root.tsx', import.meta.url), 'utf8').includes(tokens.bg));
});
test('favicon keeps its dark brand tile', () => {
  // The favicon is the bracket mark on a dark tile with a highlighter bar -
  // a standalone brand mark that must NOT track the app background, light or
  // dark. Pin the shipped tile and highlighter colours.
  const svg = readFileSync(new URL('../public/favicon.svg', import.meta.url), 'utf8');
  assert.ok(svg.includes('#0a0a0b'), 'favicon lost its dark brand tile');
  assert.ok(svg.includes('#f3e15a'), 'favicon lost its highlighter');
});
