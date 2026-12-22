import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { PrecomputedTrail } from '../types/catalog';
import { installTestDom, mockJsonResponse, uninstallTestDom } from '../test/domSetup';
import { useDdkDrawerState } from './useDdkDrawerState';

const originalFetch = globalThis.fetch;

const TABLES = [
  { tableName: 'congress_bills', plainRole: 'Bills' },
  { tableName: 'gao_reports', plainRole: 'GAO reports' },
];
const NO_TRAILS: PrecomputedTrail[] = [];
const LATE_TRAILS = [{ id: 'bill-path', title: 'From bill to law', tables: [] }] as unknown as PrecomputedTrail[];

describe('useDdkDrawerState', () => {
  beforeEach(() => {
    installTestDom();
    globalThis.fetch = (async () =>
      mockJsonResponse({ tableName: 'x', rowCount: 0, columns: [], rows: [] })) as typeof fetch;
  });

  afterEach(async () => {
    globalThis.fetch = originalFetch;
    const { cleanup } = await import('@testing-library/react');
    cleanup();
    uninstallTestDom();
  });

  const baseOptions = {
    title: 'Health bills',
    tables: TABLES,
    precomputedTrails: NO_TRAILS,
    liveDdkIndex: null,
    liveCatalogGraph: null,
    federationGraph: null,
  };

  it("keeps the reader's table when guides finish loading later", async () => {
    const { renderHook, act } = await import('@testing-library/react');
    const { result, rerender } = renderHook((options) => useDdkDrawerState(options), {
      initialProps: baseOptions,
    });
    act(() => result.current.setSelectedTable('gao_reports'));
    rerender({ ...baseOptions, precomputedTrails: LATE_TRAILS });
    assert.equal(result.current.selectedTable, 'gao_reports');

    rerender({ ...baseOptions, title: 'Another record', precomputedTrails: LATE_TRAILS });
    assert.equal(result.current.selectedTable, 'congress_bills');
  });

  it('describes a table opened by name by what it holds', async () => {
    const { renderHook } = await import('@testing-library/react');
    const { result } = renderHook(() =>
      useDdkDrawerState({ ...baseOptions, initialTableName: 'oira_reviews' })
    );
    assert.equal(result.current.tableRef?.plainRole, 'White House OIRA rule reviews');
  });
});
