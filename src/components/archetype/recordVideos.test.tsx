import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { RecordVideos } from '../../types/entities';
import { installTestDom, uninstallTestDom } from '../../test/domSetup';

const VIDEOS: RecordVideos = {
  id: 'hearing-video',
  title: 'Watch the hearing',
  subtitle: 'The official recording.',
  sourceTable: 'congressional-tech.recordings',
  items: [
    { key: 'youtube:aaaaaaaaaaa', label: 'Hearing on banks', detail: 'YouTube · 2 hr 14 min' },
    { key: 'senate:banking100126', label: 'Recording of the hearing', detail: 'Senate.gov' },
  ],
};

describe('recordings on a record page', () => {
  const realFetch = globalThis.fetch;
  beforeEach(() => {
    installTestDom();
  });
  afterEach(() => {
    globalThis.fetch = realFetch;
    uninstallTestDom();
  });

  async function show(videos: RecordVideos) {
    const { render, fireEvent, waitFor } = await import('@testing-library/react');
    const { RecordVideosSection } = await import('./RecordVideosSection');
    return { ...render(<RecordVideosSection videos={videos} />), fireEvent, waitFor };
  }

  it('loads nothing from the video site until the reader presses play', async () => {
    const { container, getByRole, fireEvent } = await show(VIDEOS);
    assert.ok(container.querySelector('iframe, video, img') === null);
    fireEvent.click(getByRole('button', { name: 'Play video: Hearing on banks' }));
    assert.match(container.querySelector('iframe')!.src, /^https:\/\/www\.youtube-nocookie\.com\/embed\/aaaaaaaaaaa\?/);
  });

  it('says so when the Senate has lost a video, and keeps the link to its page', async () => {
    globalThis.fetch = async () => new Response('Not found', { status: 404 });
    const { container, getByRole, getByText, fireEvent, waitFor } = await show(VIDEOS);
    fireEvent.click(getByRole('button', { name: /^Recording of the hearing/ }));
    await waitFor(() => getByText(/its video is missing/));
    assert.ok(container.querySelector('iframe') === null);
    assert.match(getByRole('link', { name: /Watch on Senate\.gov/ }).getAttribute('href')!, /filename=banking100126/);
  });

  it('uses the Senate’s own player when the browser cannot play its stream', async () => {
    globalThis.fetch = async () => new Response('#EXTM3U\nindex.m3u8\n');
    const { container, getByRole, fireEvent, waitFor } = await show(VIDEOS);
    const canPlayType = window.HTMLMediaElement.prototype.canPlayType;
    window.HTMLMediaElement.prototype.canPlayType = () => '';
    try {
      fireEvent.click(getByRole('button', { name: /^Recording of the hearing/ }));
      await waitFor(() => assert.match(container.querySelector('iframe')?.src ?? '', /^https:\/\/www\.senate\.gov\/isvp\//));
    } finally {
      window.HTMLMediaElement.prototype.canPlayType = canPlayType;
    }
  });
});
