import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { SHARE_IMAGE, SITE_ADDRESS } from '../data/siteName.ts';
import { parseAppHashRoute } from './destinationModel.ts';
import { shareAddressOf, sharePageHtml } from './sharePages.ts';

test('a shared address stays on the copy of the site that is open', () => {
  const page = { kind: 'dashboard', id: 'federal-budget' } as const;
  assert.equal(shareAddressOf(page, 'https://spicygov.ai/?utm=x#/dashboard/federal-budget?q=a'), 'https://spicygov.ai/dashboard/federal-budget/');
  assert.equal(
    shareAddressOf({ kind: 'topic', id: 'health' }, 'https://mikewolfd.github.io/spicydash/#/topic/health'),
    'https://mikewolfd.github.io/spicydash/topic/health/'
  );
});

test('a shared page names itself in its preview and opens the real page', () => {
  const html = sharePageHtml({ kind: 'dashboard', id: 'federal-budget' }, 'Budget & "debt"', `<b>${'long words '.repeat(40)}`);
  assert.match(html, /og:title" content="Budget &amp; &quot;debt&quot;"/);
  assert.ok(html.includes(`og:image" content="${SITE_ADDRESS}${SHARE_IMAGE}"`));
  assert.ok(!html.includes('<b>'));
  assert.ok((html.match(/og:description" content="([^"]*)"/)?.[1].length ?? 999) < 215);
  const target = html.match(/location\.replace\('\.\.\/\.\.\/(#[^']+)'\)/)?.[1] ?? '';
  assert.deepEqual(parseAppHashRoute(target), { kind: 'insight', insightId: 'federal-budget' });
});

test('the About page has a page to share, one folder down', () => {
  const html = sharePageHtml({ kind: 'about' }, 'How to use it', 'A guide.');
  assert.ok(html.includes(`og:url" content="${SITE_ADDRESS}about/"`));
  assert.ok(html.includes("location.replace('../#/about')"));
  assert.ok(html.includes('href="../favicon.svg"'));
});

test('the home page previews with the same picture', () => {
  const shell = readFileSync('index.html', 'utf8');
  assert.ok(shell.includes(`og:image" content="${SITE_ADDRESS}${SHARE_IMAGE}"`));
  assert.ok(shell.includes(`og:url" content="${SITE_ADDRESS}"`));
  const jpeg = readFileSync(`public/${SHARE_IMAGE}`);
  assert.ok(jpeg.length < 1_000_000);
});
