import { it } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SourceExcerptReader } from '../../components/rag/source-excerpt-reader.tsx';
import { excerptHref } from './source-excerpt.ts';

// A citation link is a range of offsets into one version of a document. After
// the source is re-imported those offsets point at other words, so the page
// must not mark them as the cited passage.
const v1 = 'Retries\n\nThe worker timeout is 30 seconds before a retry.\n';
const v2 = 'Retries\n\nWorkers now back off exponentially; the cap is 45 seconds.\n';
const passage = 'timeout is 30 seconds';
const start = v1.indexOf(passage);
const end = start + passage.length;

function linkSearch(href: string) {
  const params = new URL(href, 'https://intellirag.test').searchParams;
  return { start: Number(params.get('start')), end: Number(params.get('end')), version: params.has('v') ? Number(params.get('v')) : undefined };
}

it('a citation link names the version its offsets were measured in', () => {
  const href = excerptHref('retries', start, end, 1);
  assert.equal(linkSearch(href).version, 1);
});

it('a link made on version 1 does not mark text on version 2', () => {
  const highlight = { start, end, version: 1 };
  const html = renderToStaticMarkup(
    createElement(SourceExcerptReader, { doc: { id: 'd1', slug: 'retries', title: 'Retries', version: 2, body: v2 }, highlight }),
  );
  assert.doesNotMatch(html, /data-cited-passage/, `marked "${v2.slice(start, end)}" as the cited passage`);
  assert.match(html, /cited in version 1/i, 'the page says why nothing is marked');
});

it('a link made on the current version still marks exactly the cited passage', () => {
  const html = renderToStaticMarkup(
    createElement(SourceExcerptReader, { doc: { id: 'd1', slug: 'retries', title: 'Retries', version: 1, body: v1 }, highlight: { start, end, version: 1 } }),
  );
  assert.match(html, new RegExp(`<mark[^>]*data-cited-passage[^>]*>${passage}</mark>`));
});
