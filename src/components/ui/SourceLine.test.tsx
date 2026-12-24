import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { SourceLine } from './SourceLine';

test('a list names its publisher and links to the page about that source', () => {
  const html = renderToStaticMarkup(<SourceLine sourceTable="foreign_assistance_observations" />);
  assert.match(html, /Source: ForeignAssistance\.gov/);
  assert.match(html, /href="#\/sources\/foreign-assistance"/);
  assert.equal(renderToStaticMarkup(<SourceLine />), '');
});
