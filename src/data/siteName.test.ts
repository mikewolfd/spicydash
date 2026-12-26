import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { SITE_NAME, SITE_SUMMARY } from './siteName.ts';

test('the page shell and metadata use the site name', () => {
  const shell = readFileSync('index.html', 'utf8');
  assert.ok(shell.includes(`<title>${SITE_NAME} · `));
  assert.ok(shell.includes(`property="og:site_name" content="${SITE_NAME}"`));
  assert.ok(shell.includes(`${SITE_NAME} needs JavaScript`));
  assert.equal(shell.split(`content="${SITE_SUMMARY}"`).length - 1, 2, 'the search and link preview descriptions');
  assert.equal(JSON.parse(readFileSync('metadata.json', 'utf8')).name, SITE_NAME);
});
