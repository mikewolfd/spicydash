import assert from 'node:assert/strict';
import test from 'node:test';
import { judgeLinkStatus, listSampleLinks } from './check-links.ts';

test('every link pattern has a sample that still builds an https link', () => {
  const links = listSampleLinks();
  assert.equal(new Set(links).size, links.length);
  for (const url of links) assert.equal(new URL(url).protocol, 'https:', url);
});

test('a site that refuses scripts is not reported as a missing page', () => {
  assert.deepEqual([200, 404, 410, 403, 503].map(judgeLinkStatus), ['ok', 'gone', 'gone', 'unclear', 'unclear']);
});
