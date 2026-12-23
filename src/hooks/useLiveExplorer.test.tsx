import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { useState } from 'react';
import type { DashboardExploreResponse } from '../types/entities';
import type { ExplorerRequest } from '../types/navigation';
import { installTestDom, mockJsonResponse, uninstallTestDom } from '../test/domSetup';
import { useLiveExplorer } from './useLiveExplorer';

const originalFetch = globalThis.fetch;

const DEFENSE_AWARDS: DashboardExploreResponse = {
  insightId: 'awards-and-leases',
  title: 'Federal awards',
  subtitle: '',
  searchPlaceholder: '',
  sourceTable: 'usaspending_awards',
  tabs: [{ id: 'awards', label: 'Awards' }, { id: 'leases', label: 'Leases' }],
  activeTab: 'awards',
  activeFilter: 'all',
  query: '',
  dir: 'desc',
  page: 1,
  pageSize: 10,
  totalRows: 1,
  totalPages: 1,
  columns: [
    { key: 'agency', label: 'Agency' },
    { key: 'amount', label: 'Amount', align: 'right' },
    { key: 'date', label: 'Signed date', mono: true },
  ],
  rows: [{ id: '1', cells: { agency: 'Department of Defense', amount: '$4.2M', date: 'Dec 1, 2026' } }],
};

/** The build publishes the first page of each tab in one file, and each whole table in its own. */
function publishedFile(url: string) {
  const { insightId, title, subtitle, searchPlaceholder, sourceTable, tabs, columns, rows } = DEFENSE_AWARDS;
  const table = { insightId, title, subtitle, searchPlaceholder, sourceTable, tabs, columns, rows };
  const tab = url.match(/awards-and-leases\/(\w+)\.json/)?.[1];
  if (tab) return { ...table, activeTab: tab };
  return { defaultTab: 'awards', tabs: { awards: DEFENSE_AWARDS, leases: { ...DEFENSE_AWARDS, activeTab: 'leases' } } };
}

describe('useLiveExplorer', () => {
  let failing = false;

  beforeEach(() => {
    installTestDom();
    failing = false;
    globalThis.fetch = (async (url: unknown) =>
      failing
        ? mockJsonResponse({ error: 'upstream' }, 503)
        : mockJsonResponse(publishedFile(String(url)))) as typeof fetch;
  });

  afterEach(async () => {
    globalThis.fetch = originalFetch;
    const { cleanup } = await import('@testing-library/react');
    cleanup();
    uninstallTestDom();
  });

  async function renderExplorer(initial?: ExplorerRequest) {
    const { renderHook, waitFor } = await import('@testing-library/react');
    const { result } = renderHook(() => {
      const [submitted, setSubmitted] = useState<ExplorerRequest | undefined>(initial);
      return { submitted, explorer: useLiveExplorer('awards-and-leases', submitted, setSubmitted) };
    });
    await waitFor(() => assert.equal(result.current.explorer.loading, false));
    return result;
  }

  it('does not leave rows of the old filter under a new filter that failed to load', async () => {
    const { act, waitFor } = await import('@testing-library/react');
    const result = await renderExplorer();
    assert.equal(result.current.explorer.data?.rows.length, 1);

    failing = true;
    act(() => result.current.explorer.pushUpdate({ filter: 'Department of Energy' }));
    await waitFor(() => assert.ok(result.current.explorer.error));
    assert.deepEqual(result.current.explorer.data?.rows, []);
    assert.equal(result.current.explorer.hasRowsForRequest, false);
    // The controls that let the reader pick something else stay
    assert.equal(result.current.explorer.data?.tabs?.length, 2);
  });

  it('sorts text from A first, and amounts and dates from the top first', async () => {
    const { act, waitFor } = await import('@testing-library/react');
    const result = await renderExplorer();
    const firstClick = async (column: string) => {
      act(() => result.current.explorer.handleSort(column));
      await waitFor(() => assert.equal(result.current.explorer.loading, false));
      return result.current.submitted?.dir;
    };
    assert.equal(await firstClick('agency'), 'asc');
    assert.equal(await firstClick('amount'), 'desc');
    assert.equal(await firstClick('date'), 'desc');
    assert.equal(await firstClick('date'), 'asc');
  });

  it('exports the tab the reader asked for, not the one still on screen', async () => {
    const { act } = await import('@testing-library/react');
    const result = await renderExplorer();
    act(() => result.current.explorer.pushUpdate({ tab: 'leases' }));
    assert.match((await result.current.explorer.loadCsv(new AbortController().signal)).filename, /leases/);
  });

  it('drops the sort of one tab when another tab opens', async () => {
    const { act } = await import('@testing-library/react');
    const result = await renderExplorer({ query: '', filter: 'all', sort: 'amount', dir: 'desc' });
    act(() => result.current.explorer.pushUpdate({ tab: 'leases' }));
    assert.equal(result.current.submitted?.sort, undefined);
    assert.equal(result.current.submitted?.tab, 'leases');
  });
});
