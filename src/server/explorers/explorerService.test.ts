import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { CatalogManifestCache } from '../manifestService.ts';
import {
  readExplorerSliceRows,
  type ExplorerDataset,
  type ExplorerDatasetLoader,
} from './explorerCore.ts';
import { createExplorerDatasetStore } from './explorerService.ts';

const MANIFEST: CatalogManifestCache = {
  releaseId: 'store-test',
  releaseShortId: 'store',
  updatedDate: 'Dec 22, 2026',
  fetchedAt: 0,
  tableCount: 0,
  totalRows: 0,
  byTableName: {},
  tableRowCounts: {},
};
const readManifest = async () => MANIFEST;

const TABS = [{ id: 'leases', label: 'Leases' }, { id: 'awards', label: 'Awards' }];

function countingLoader() {
  const opened: string[] = [];
  const loader: ExplorerDatasetLoader = async ({ requestedTab }) => {
    const activeTab = TABS.some((t) => t.id === requestedTab) ? requestedTab! : 'leases';
    opened.push(activeTab);
    await new Promise((resolve) => setTimeout(resolve, 5));
    const dataset: ExplorerDataset = {
      title: activeTab, subtitle: '', searchPlaceholder: '', sourceTable: 't', tabs: TABS, activeTab,
      columns: [{ key: 'v', label: 'Value' }],
      rows: [{ id: '1', cells: { v: '$1.2B' } }, { id: '2', cells: { v: '$45K' } }],
    };
    return dataset;
  };
  return { loader, opened };
}

describe('explorer dataset store', () => {
  const originalWarn = console.warn;
  before(() => { console.warn = () => undefined; });
  after(() => { console.warn = originalWarn; });

  it('serves unknown tab names from the default tab without new cache entries', async () => {
    const { loader, opened } = countingLoader();
    const store = createExplorerDatasetStore({ d: loader }, readManifest);
    for (const tab of ['a', 'b', 'c', undefined, 'leases']) {
      assert.equal((await store.load('d', tab)).activeTab, 'leases');
    }
    assert.deepEqual(opened, ['leases']);
    assert.equal(store.size, 1);
    assert.equal((await store.load('d', 'awards')).activeTab, 'awards');
    assert.equal((await store.load('d', 'x')).activeTab, 'leases');
    assert.deepEqual(opened, ['leases', 'awards']);
    assert.equal(store.size, 2);
  });

  it('builds a dataset once for requests that arrive together', async () => {
    const { loader, opened } = countingLoader();
    const store = createExplorerDatasetStore({ d: loader }, readManifest);
    await Promise.all([store.load('d', 'awards'), store.load('d', 'awards'), store.load('d', 'awards')]);
    assert.deepEqual(opened, ['awards']);
  });

  it('turns off sorting for money columns that carry no values', async () => {
    const store = createExplorerDatasetStore({ d: countingLoader().loader }, readManifest);
    assert.equal((await store.load('d')).columns[0].sortable, false);
  });

  it('fails, and tries again next time, when a loader hid a failed read behind an empty list', async () => {
    let attempts = 0;
    const loader: ExplorerDatasetLoader = async ({ manifest }) => {
      attempts += 1;
      const rows = attempts === 1
        ? await readExplorerSliceRows(manifest, 'sam_exclusion_observations', ['uei']).catch(() => [])
        : [{ name: 'Acme' }];
      return {
        title: '', subtitle: '', searchPlaceholder: '', sourceTable: 't', activeTab: 'default',
        columns: [], rows: rows.map((_, i) => ({ id: String(i), cells: {} })),
      };
    };
    const store = createExplorerDatasetStore({ d: loader }, readManifest);
    await assert.rejects(store.load('d'), /could not be loaded right now/);
    assert.equal(store.size, 0);
    assert.equal((await store.load('d')).rows.length, 1);
    assert.equal(attempts, 2);
  });
});
