import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { EntityConnectionFile } from '../../utils/entities/connectionFiles';
import { installTestDom, mockJsonResponse, uninstallTestDom } from '../../test/domSetup';

const originalFetch = globalThis.fetch;

const FILE: EntityConnectionFile = {
  releaseId: 'seed-v72',
  ids: ['org:college'],
  names: ['Example College'],
  groupsPerName: [2],
  groupKinds: [0, 1],
  groupRows: [1, 1],
  groupCounts: [[70, 5, 0, 0], 0],
  kinds: [['granted_to', 'incoming'], ['ultimate_parent', 'outgoing']],
  // The parent is in another file, which this page has no use for.
  others: ['org:foundation', 9],
  otherNames: ['Sample Foundation'],
  places: [-1],
  packed: { states: [1, 1], froms: [0, -1], throughs: [-1, -1], episodes: [-1, -1], precisions: [-1, -1], details: [-1, -1], sources: [-1, -1] },
  texts: ['2019-01-01'],
  controllers: {},
};

describe('MoreConnectionsSection', () => {
  beforeEach(() => {
    installTestDom();
  });

  afterEach(async () => {
    globalThis.fetch = originalFetch;
    const { cleanup } = await import('@testing-library/react');
    cleanup();
    uninstallTestDom();
  });

  it('lists grants with their full count, and not the kinds that the main list has', async () => {
    let filesRead = 0;
    globalThis.fetch = (async (url: RequestInfo | URL) => {
      if (!String(url).includes('entity-connections')) return new Response('', { status: 404 });
      filesRead += 1;
      return mockJsonResponse(FILE);
    }) as typeof fetch;
    const { render, screen } = await import('@testing-library/react');
    const { MoreConnectionsSection } = await import('./MoreConnectionsSection');
    render(<MoreConnectionsSection entityId="org:college" />);
    assert.ok(await screen.findByRole('link', { name: 'Sample Foundation' }));
    assert.ok(screen.getByText('75 records. This page has 1 of them, the first of each kind by name.'));
    assert.equal(filesRead, 1);
  });

  it('omits lists named in excludeLists so duplicate Education cards never render', async () => {
    globalThis.fetch = (async (url: RequestInfo | URL) => {
      if (!String(url).includes('entity-connections')) return new Response('', { status: 404 });
      return mockJsonResponse(FILE);
    }) as typeof fetch;
    const { render, screen } = await import('@testing-library/react');
    const { MoreConnectionsSection } = await import('./MoreConnectionsSection');
    render(<MoreConnectionsSection entityId="org:college" excludeLists={['grants']} whenNone={<span>none-left</span>} />);
    assert.ok(await screen.findByText('none-left'));
    assert.ok(screen.queryByRole('link', { name: 'Sample Foundation' }) === null);
  });
});
