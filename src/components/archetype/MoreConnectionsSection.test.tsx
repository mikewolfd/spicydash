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
  others: ['org:foundation', 'org:parent'],
  otherNames: ['Sample Foundation', 'Parent System'],
  places: [],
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
    globalThis.fetch = (async (url: RequestInfo | URL) =>
      String(url).includes('entity-connections') ? mockJsonResponse(FILE) : new Response('', { status: 404 })) as typeof fetch;
    const { render, screen } = await import('@testing-library/react');
    const { MoreConnectionsSection } = await import('./MoreConnectionsSection');
    render(<MoreConnectionsSection entityId="org:college" />);
    assert.ok(await screen.findByRole('link', { name: 'Sample Foundation' }));
    assert.ok(screen.getByText('75 records. This page holds 1, the first of each kind by name, and lists a repeated one once.'));
    assert.ok(!screen.queryByText('Parent System'));
  });
});
