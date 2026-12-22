import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { installTestDom, uninstallTestDom } from '../../test/domSetup';
import type { DashboardExploreResponse } from '../../types/entities';

const originalFetch = globalThis.fetch;

function explorerResponse(overrides: Partial<DashboardExploreResponse> = {}): DashboardExploreResponse {
  return {
    insightId: 'campaign-committees-and-groups',
    title: 'Search committees',
    subtitle: 'Committees in this release.',
    searchPlaceholder: 'Search committees',
    sourceTable: 'fec_committees',
    activeTab: 'joint',
    activeFilter: 'all',
    query: '',
    dir: 'desc',
    page: 1,
    pageSize: 10,
    totalRows: 1,
    totalPages: 1,
    columns: [{ key: 'name', label: 'Committee' }],
    rows: [{ id: 'c1', cells: { name: 'Victory Fund' } }],
    ...overrides,
  };
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('UnifiedLiveExplorerBlock', () => {
  beforeEach(() => {
    installTestDom();
  });

  afterEach(async () => {
    const { cleanup } = await import('@testing-library/react');
    cleanup();
    globalThis.fetch = originalFetch;
    uninstallTestDom();
  });

  async function renderExplorer(respond: () => Response) {
    globalThis.fetch = (async () => respond()) as typeof fetch;
    const testing = await import('@testing-library/react');
    const { UnifiedLiveExplorerBlock } = await import('./UnifiedLiveExplorerBlock');
    testing.render(
      <UnifiedLiveExplorerBlock
        insightId="campaign-committees-and-groups"
        onExplore={() => undefined}
      />
    );
    return testing;
  }

  it('shows a failed load as an error with a retry, not as an empty table', async () => {
    let fail = true;
    const { screen, fireEvent } = await renderExplorer(() =>
      fail ? jsonResponse(503, { error: 'unavailable' }) : jsonResponse(200, explorerResponse())
    );
    const retry = await screen.findByRole('button', { name: 'Retry' });
    assert.ok(screen.queryByRole('table') === null);
    assert.ok(screen.queryByText(/no records/i) === null);

    fail = false;
    fireEvent.click(retry);
    assert.ok((await screen.findAllByText('Victory Fund')).length >= 1);
    assert.ok(screen.queryByRole('button', { name: 'Retry' }) === null);
  });

  it('says when names or links are missing from the rows it shows', async () => {
    const { screen } = await renderExplorer(() =>
      jsonResponse(200, explorerResponse({ missingDetailTables: ['fec_candidates'] }))
    );
    assert.ok(await screen.findByText(/Some names, dates or links are missing/));
    assert.ok(screen.getAllByText('Victory Fund').length >= 1);
  });
});
