import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { findSenateStream, formatVideoLength, resolveVideoSource, videoKeyOfUrl } from './videoSources.ts';

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

/** Serves these playlists, and answers "not found" for every other address. */
function servePlaylists(playlists: Record<string, string>): void {
  globalThis.fetch = async (input) => {
    const text = playlists[String(input)];
    return new Response(text ?? 'Not found', { status: text === undefined ? 404 : 200 });
  };
}

test('a recording plays from the site its key names', () => {
  assert.equal(resolveVideoSource('youtube:--W0WYOb27o')?.pageUrl, 'https://www.youtube.com/watch?v=--W0WYOb27o');
  const senate = resolveVideoSource('senate:appropsB062525');
  assert.equal(senate?.pageUrl, 'https://www.senate.gov/isvp/?comm=approps&filename=appropsB062525');
  assert.ok(senate?.provider === 'senate' && senate.streamUrls[1].endsWith('/appropriations/appropsB062525_1/master.m3u8'));
});

test('a key that no player can play is left out', () => {
  for (const key of ['senate:xxxx011426', 'senate:commerceMMDDYY', 'senate:constructor011426', 'youtube:short', 'facebook:1', '']) {
    assert.equal(resolveVideoSource(key), undefined, key);
  }
});

test('the address of a recording gives its key', () => {
  assert.equal(videoKeyOfUrl('https://www.senate.gov/isvp/?comm=intel&filename=intel101717'), 'senate:intel101717');
  assert.equal(videoKeyOfUrl('https://www-senate-gov-msl3archive.akamaized.net/srs_srs/csce061313_1/master.m3u8'), 'senate:csce061313');
  assert.equal(videoKeyOfUrl('https://www.youtube.com/watch?v=TloVVYAApUI'), 'youtube:TloVVYAApUI');
  assert.equal(videoKeyOfUrl('https://www.c-span.org/video/?1'), undefined);
  assert.equal(videoKeyOfUrl('not an address'), undefined);
});

test('a stream whose video has moved to the archive plays from the archive', async () => {
  servePlaylists({
    'https://store.test/a/master.m3u8': '#EXTM3U\nold.m3u8?x=1\n',
    'https://archive.test/a/master.m3u8': '#EXTM3U\r\nparts/index.m3u8\r\n',
    'https://archive.test/a/parts/index.m3u8': '#EXTM3U\n#EXTINF:12,\n1.ts\n',
  });
  const signal = new AbortController().signal;
  const both = ['https://store.test/a/master.m3u8', 'https://archive.test/a/master.m3u8'];
  assert.equal(await findSenateStream(both, signal), both[1]);
  assert.equal(await findSenateStream([both[0]], signal), undefined);
});

test('lengths read as hours and minutes', () => {
  assert.deepEqual([39, 3600, 8040].map(formatVideoLength), ['1 min', '1 hr', '2 hr 14 min']);
});
